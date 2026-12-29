'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@/features/auth/AuthContext';
import { currentCollaborationScope } from '@/hooks/useInvitations';
import { deviceReminderZone,parseReminderWallTime,localReminderInput,reviewedPaymentReminder,reminderScopeMatches,type ReminderReadScope } from '@/lib/reminderReview';
import { useFriends } from '@/hooks/useFriends';
import {
  useCancelReminder,
  useCompleteReminder,
  useCreateBudgetReminder,
  useCreateReminder,
  useCreateSettlementReminder,
  useIncomingReminders,
  usePauseReminder,
  usePingUser,
  useReminders,
  useResumeReminder,
  useRescheduleReminder,
  useTripReminders,
} from '@/hooks/useReminders';
import { useMyTrips } from '@/hooks/useTrips';
import { formatCurrency } from '@/lib/formatters';
import { showConfirmDialog } from '@/stores/dialog.store';
import { showToast } from '@/stores/toast.store';
import type { ReminderItem } from '@/api/reminders';
import { FilterBar } from '@/design-system/components/FilterBar';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { EmptyState, RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
import { GlassCard } from '@/design-system/components/GlassCard';
import { Input } from '@/design-system/components/Input';
import { Modal } from '@/design-system/components/Modal';
import { PageHeroBanner } from '@/design-system/components/PageHeroBanner';
import { ScrollableTabs } from '@/design-system/components/SegmentedControl';
import { Typography } from '@/design-system/components/Typography';

type FilterKey =
  | 'all'
  | 'active'
  | 'overdue'
  | 'payment'
  | 'completed'
  | 'paused';

const FILTERS: Array<{ key: FilterKey; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'active', label: 'Active' },
  { key: 'overdue', label: 'Overdue' },
  { key: 'payment', label: 'Payment Pings' },
  { key: 'completed', label: 'Completed' },
  { key: 'paused', label: 'Paused' },
];

const FREQUENCY_OPTIONS = [
  { key: 'once', label: 'Once' },
  { key: 'daily', label: 'Daily' },
  { key: 'weekly', label: 'Weekly' },
  { key: 'monthly', label: 'Monthly' },
  { key: 'custom_days', label: 'Custom days' },
] as const;

function isReminderOverdue(rem: ReminderItem): boolean {
  const dueAt = rem.nextTriggerAt ?? rem.nextSendAt;
  if (rem.status !== 'active' || !dueAt) return false;
  const ts = new Date(dueAt).getTime();
  return !Number.isNaN(ts) && ts < Date.now();
}

/**
 * Formats raw currency code substrings like "INR 5000" inside reminder copy
 * using Wakeru's standard currency formatter (e.g. "₹5,000.00").
 */
function formatReminderMessage(message: string): string {
  if (!message) return '';
  return message.replace(
    /\b(INR|USD|EUR|GBP|AED|THB|SGD|AUD|CAD)\s+(\d+(?:,\d+)*(?:\.\d+)?)\b/gi,
    (_full, code: string, rawAmount: string) => {
      const numeric = Number(rawAmount.replace(/,/g, ''));
      if (!Number.isFinite(numeric)) return _full;
      return formatCurrency(numeric, code.toUpperCase());
    },
  );
}

export interface RemindersClientProps {
  initialCreate?: boolean;
  initialType?: string;
  initialTargetUserId?: string;
  initialAmount?: string;
  initialTripId?: string;
}

export function RemindersClient(props:RemindersClientProps={}) {
  const {user}=useAuth();
  return <RemindersPane key={JSON.stringify([user?._id,currentCollaborationScope()])} {...props}/>;
}
function RemindersPane({
  initialCreate = false,
  initialType,
  initialTargetUserId = '',
  initialAmount = '',
  initialTripId = '',
}: RemindersClientProps = {}) {
  const viewerScope=currentCollaborationScope(),timeZone=deviceReminderZone();
  const [page,setPage]=useState(1);
  const [scheduleTime,setScheduleTime]=useState('');
  const [customDays,setCustomDays]=useState('3');
  const [reschedule,setReschedule]=useState<{item:ReminderItem;value:string;scope:ReminderReadScope}|null>(null);
  const [filter, setFilter] = useState<FilterKey>('all');
  const [tripFilterId, setTripFilterId] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [createOpen, setCreateOpen] = useState(initialCreate);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  const [newTitle, setNewTitle] = useState('');
  const [newMessage, setNewMessage] = useState('');
  const [newType, setNewType] = useState<'custom' | 'settlement' | 'budget'>(
    initialType === 'settlement' || initialType === 'budget' || initialType === 'custom'
      ? initialType
      : 'custom',
  );
  const [newFrequency, setNewFrequency] = useState<string>('once');
  const [selectedTripId, setSelectedTripId] = useState(initialTripId);
  const [selectedFriendId, setSelectedFriendId] = useState(initialTargetUserId);
  const [settlementAmount, setSettlementAmount] = useState(initialAmount);
  const [budgetCategory, setBudgetCategory] = useState('Food');
  const [budgetPercent, setBudgetPercent] = useState('85');

  useEffect(() => {
    if (!openMenuId) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(e.target as Node)
      ) {
        setOpenMenuId(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenuId(null);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenuId]);

  const {
    data: myReminders,
    isLoading: loadingMine,
    isError: errorMine,
    refetch: refetchMine,pageInfo,
  } = useReminders({page,limit:50});
  const {
    data: incomingReminders,
    isLoading: loadingIncoming,
    isError: errorIncoming,
    refetch: refetchIncoming,
  } = useIncomingReminders();
  const {
    data: tripScopedReminders,
    isLoading: loadingTripReminders,
    isError: errorTripReminders,
    refetch: refetchTripReminders,
  } = useTripReminders(tripFilterId);
  const { data: friends = [] } = useFriends();
  const { data: tripsPages } = useMyTrips();
  const myTrips = useMemo(
    () => tripsPages?.pages.flatMap((p) => p?.trips ?? []) ?? [],
    [tripsPages],
  );

  const createMutation = useCreateReminder();
  const createSettlementMutation = useCreateSettlementReminder();
  const createBudgetMutation = useCreateBudgetReminder();
  const completeMutation = useCompleteReminder();
  const pauseMutation = usePauseReminder();
  const resumeMutation = useResumeReminder();
  const rescheduleMutation=useRescheduleReminder();
  const cancelMutation = useCancelReminder();
  const pingMutation = usePingUser();

  const allReminders = useMemo<ReminderItem[]>(() => {
    if (tripFilterId) {
      return tripScopedReminders || [];
    }
    const merged = [...(myReminders || []), ...(incomingReminders || [])];
    return Array.from(new Map(merged.map((item) => [item._id, item])).values());
  }, [tripFilterId, tripScopedReminders, myReminders, incomingReminders]);

  const activeCount = allReminders.filter((r) => r.status === 'active').length;
  const overdueCount = allReminders.filter(isReminderOverdue).length;
  const completedCount = allReminders.filter((r) => r.status === 'completed').length;
  const paymentCount = allReminders.filter(
    (r) => r.type === 'payment' || r.type === 'settlement',
  ).length;
  const completionRate =
    allReminders.length > 0 ? Math.round((completedCount / allReminders.length) * 100) : 0;

  const filteredReminders = useMemo(() => {
    return allReminders.filter((r) => {
      if (filter === 'active' && r.status !== 'active') return false;
      if (filter === 'overdue' && !isReminderOverdue(r)) return false;
      if (filter === 'completed' && r.status !== 'completed') return false;
      if (filter === 'paused' && r.status !== 'paused') return false;
      if (filter === 'payment' && r.type !== 'payment' && r.type !== 'settlement')
        return false;

      const q = searchQuery.trim().toLowerCase();
      if (!q) return true;
      return (
        (r.title || '').toLowerCase().includes(q) ||
        (r.message || '').toLowerCase().includes(q)
      );
    });
  }, [allReminders, filter, searchQuery]);

  const groupedSections = useMemo(() => {
    const overdue = filteredReminders.filter(isReminderOverdue);
    const activeUpcoming = filteredReminders.filter(
      (r) => r.status === 'active' && !isReminderOverdue(r),
    );
    const inactive = filteredReminders.filter((r) => r.status !== 'active');
    return [
      { key: 'overdue', title: 'Overdue & Needs Attention', items: overdue },
      { key: 'upcoming', title: 'Scheduled & Active', items: activeUpcoming },
      { key: 'other', title: 'Paused & Completed', items: inactive },
    ].filter((s) => s.items.length > 0);
  }, [filteredReminders]);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();

    const resetAndClose = () => {
      setCreateOpen(false);
      setNewTitle('');
      setNewMessage('');
      setSelectedTripId('');
      setSelectedFriendId('');
      setSettlementAmount('');
      setScheduleTime('');
      showToast.success('Created', 'Reminder scheduled.');
    };
    const onError = (err: unknown) => {
      showToast.error(
        'Create Failed',
        err instanceof Error ? err.message : 'Unable to create reminder.',
      );
    };

    if (newType === 'settlement') {
      const numeric=Number(settlementAmount),selectedTrip=myTrips.find(t=>(t._id||t.id)===selectedTripId);
      const currency=selectedTrip?.baseCurrency||selectedTrip?.currency;
      if(!selectedFriendId||!selectedTripId||!selectedTrip||!currency||!Number.isFinite(numeric)||numeric<=0){
        showToast.warning('Review required','Choose the exact trip, payer and amount.');return;
      }
      const scope=currentCollaborationScope();
      showConfirmDialog({title:'Schedule settlement reminder?',message:'Request a daily reminder for '+currency+' '+numeric+' from the selected payer in "'+selectedTrip.title+'"? The server must verify a unique outstanding transfer. Delivery depends on their preferences.',confirmLabel:'Schedule',onConfirm:()=>{
        if(!reminderScopeMatches(scope,currentCollaborationScope()))return;
        createSettlementMutation.mutate({toUserId:selectedFriendId,tripId:selectedTripId,amount:numeric,currency},{onSuccess:resetAndClose,onError});
      }});
      return;
    }

    if (newType === 'budget') {
      const pct = Number(budgetPercent);
      if (!budgetCategory.trim() || !Number.isFinite(pct) || pct < 0) {
        showToast.warning('Budget Alert', 'Enter category name and threshold percent.');
        return;
      }
      createBudgetMutation.mutate(
        {
          category: budgetCategory.trim(),
          spentPercent: pct,
          month: new Date().toISOString().slice(0, 7),
        },
        { onSuccess: resetAndClose, onError },
      );
      return;
    }

    if (!newTitle.trim() || !newMessage.trim()) {
      showToast.warning('Missing Info', 'Enter a reminder title and message.');
      return;
    }

    const first=parseReminderWallTime(scheduleTime,timeZone);
    const every=Number(customDays);
    if(!first){showToast.warning('Choose a future time','Enter a valid first reminder time in '+timeZone+'.');return;}
    if(newFrequency==='custom_days'&&(!Number.isInteger(every)||every<1||every>30)){showToast.warning('Custom days','Choose 1 to 30 days.');return;}
    createMutation.mutate({
      title:newTitle.trim(),message:newMessage.trim(),type:'custom',frequency:newFrequency,
      ...(newFrequency==='custom_days'?{customDays:every}:{}),
      tripId:selectedTripId||undefined,nextTriggerAt:first,timeZone,
    },{onSuccess:resetAndClose,onError});

  };

  const handlePing = (rem: ReminderItem) => {
    const review=reviewedPaymentReminder(rem,currentCollaborationScope());
    if(!review){showToast.warning('Review payment first','Open the current settlement transfer; an exact outstanding payment is required.');return;}
    showConfirmDialog({title:'Request payment reminder?',message:'Request a reminder for '+review.currency+' '+review.amount+' from the reviewed payer? Delivery depends on their notification preferences.',confirmLabel:'Request reminder',
      onConfirm:()=>{if(reminderScopeMatches(review.scope,currentCollaborationScope()))pingMutation.mutate(review,{
        onSuccess:()=>showToast.success('Reminder processed','Delivery depends on recipient settings.'),
      });}});
  };

  const handleCancel = (reminderId: string) => {
    showConfirmDialog({
      title: 'Cancel Reminder?',
      message: 'Are you sure you want to delete this reminder?',
      confirmLabel: 'Remove',
      destructive: true,
      onConfirm: () => {
        if(!reminderScopeMatches(viewerScope,currentCollaborationScope()))return;
        cancelMutation.mutate({ reminderId });
      },
    });
  };

  const isLoading =
    (tripFilterId ? loadingTripReminders : loadingMine || loadingIncoming) &&
    allReminders.length === 0;

  return (
    <div className="mx-auto w-full max-w-4xl space-y-4 lg:flex lg:h-[calc(100dvh-7.5rem)] lg:flex-col lg:overflow-hidden">
      <PageHeroBanner
        className="shrink-0"
        eyebrow="PRODUCTIVITY"
        title="Reminders & Payment Pings"
        subtitle="Review current payment reminders and schedule personal travel reminders."
        actions={
          <Button
            variant="primary"
            size="sm"
            onClick={() => setCreateOpen(true)}
            leftIcon={<AppIcon name="plus" size={16} />}
            style={{ borderRadius: 'var(--token-semantic-radii-pill)' }}
          >
            New Reminder
          </Button>
        }
      />

      <Typography variant="caption" color="textSecondary">{tripFilterId?'Current trip reminders (up to 100).':pageInfo?'Page '+page+': '+(myReminders?.length??0)+' of '+pageInfo.total+' personal reminders, plus current incoming reminders. Counts and search apply to this page.':(tripFilterId?errorTripReminders:errorMine||errorIncoming)?'Current reminder data unavailable.': 'Loading current reminder counts.'}</Typography>
      {/* KPIs */}
      <GlassCard variant="prominent" padding="md" className="shrink-0">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 tabular-nums">
          <div>
            <Typography variant="caption" color="textSecondary">
              ACTIVE
            </Typography>
            <Typography variant="h2" weight="bold" color="textPrimary">
              {activeCount}
              {overdueCount > 0 ? ` (${overdueCount} due)` : ''}
            </Typography>
          </div>
          <div>
            <Typography variant="caption" color="textSecondary">
              PAYMENT PINGS
            </Typography>
            <Typography variant="h2" weight="bold" color="textPrimary">
              {paymentCount}
            </Typography>
          </div>
          <div>
            <Typography variant="caption" color="textSecondary">
              COMPLETED
            </Typography>
            <Typography variant="h2" weight="bold" color="textPrimary">
              {completedCount}
            </Typography>
          </div>
          <div>
            <Typography variant="caption" color="textSecondary">
              COMPLETION RATE
            </Typography>
            <Typography variant="h2" weight="bold" color="textPrimary">
              {completionRate}%
            </Typography>
          </div>
        </div>
      </GlassCard>

      {/* Search & Filters */}
      <div className="shrink-0 space-y-3">
        <FilterBar
          searchValue={searchQuery}
          onSearchChange={setSearchQuery}
          searchPlaceholder="Search reminders..."
          activeFilterCount={Number(Boolean(tripFilterId)) + Number(filter !== 'all')}
          onResetFilters={() => {
            setTripFilterId('');
            setFilter('all');
            setPage(1);
          }}
        >
          {myTrips.length > 0 && (
            <select
              aria-label="Filter by trip"
              value={tripFilterId}
              onChange={(e) => setTripFilterId(e.target.value)}
              className="min-h-10 rounded-xl border px-3 py-2 text-sm font-medium cursor-pointer"
              style={{
                borderColor: 'var(--token-semantic-colors-border-default)',
                backgroundColor: 'var(--token-semantic-colors-surface-raised)',
                color: 'var(--token-semantic-colors-text-primary)',
                boxShadow: 'var(--token-semantic-shadows-card)',
              }}
            >
              <option value="">All Trips & Personal</option>
              {myTrips.map((tr) => (
                <option key={tr._id || tr.id} value={tr._id || tr.id}>
                  {tr.title}
                </option>
              ))}
            </select>
          )}
        <ScrollableTabs<FilterKey>
          tabs={FILTERS}
          activeKey={filter}
          onChange={setFilter}
        />
        </FilterBar>
        {!tripFilterId&&pageInfo&&(<div className="flex gap-2"><Button size="sm" variant="outline" disabled={page<=1} onClick={()=>setPage(p=>Math.max(1,p-1))}>Previous</Button><Button size="sm" variant="outline" disabled={page*pageInfo.limit>=pageInfo.total} onClick={()=>setPage(p=>p+1)}>Next</Button></div>)}
      </div>

      <div className="min-w-0 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1">
        {isLoading ? (
          <div className="space-y-3">
            <Skeleton height={100} />
            <Skeleton height={100} />
          </div>
        ) : (tripFilterId ? errorTripReminders : errorMine || errorIncoming) &&
          filteredReminders.length === 0 ? (
          <RetryErrorState
            title="Unable to Load Reminders"
            message="Could not fetch your reminders from the server."
            onRetry={() => {
              if (tripFilterId) void refetchTripReminders();
              else void Promise.all([refetchMine(), refetchIncoming()]);
            }}
          />
        ) : filteredReminders.length === 0 ? (
          <Card variant="outlined" padding="lg">
            <EmptyState
              icon="bell"
              title="No Reminders Found"
              description="Create a reminder for settlements, trip checkpoints, or budgets."
              actionLabel="Create Reminder"
              onAction={() => setCreateOpen(true)}
            />
          </Card>
        ) : (
          <div className="space-y-6 pb-1">
            {groupedSections.map((section) => (
              <div key={section.key} className="space-y-3">
                <Typography variant="caption" weight="bold" color="textSecondary">
                  {section.title.toUpperCase()} ({section.items.length})
                </Typography>
                {section.items.map((rem) => {
                  const isPaused = rem.status === 'paused';
                  const overdue = isReminderOverdue(rem);
                  const isOwner=rem.userId===viewerScope.userId;
                  const isPaymentType =
                    rem.type === 'payment' || rem.type === 'settlement';

                  return (
                    <GlassCard key={rem._id} variant="medium" padding="md" className="space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="default" size="sm">
                            {(rem.type || 'custom').toUpperCase()}
                          </Badge>
                          <Badge
                            variant={
                              overdue
                                ? 'danger'
                                : rem.status === 'completed'
                                  ? 'success'
                                  : isPaused
                                    ? 'warning'
                                    : 'info'
                            }
                            size="sm"
                          >
                            {overdue ? 'OVERDUE' : (rem.status || 'active').toUpperCase()}
                          </Badge>
                          {rem.frequency && rem.frequency !== 'once' && (
                            <Badge variant="neutral" size="sm">
                              {rem.frequency.toUpperCase()}
                            </Badge>
                          )}
                        </div>
                        <Typography variant="body" weight="bold" color="textPrimary" className="mt-1.5">
                          {rem.title}
                        </Typography>
                        <Typography variant="caption" color="textSecondary">
                          {formatReminderMessage(rem.message)}
                        </Typography>
                        {(rem.nextTriggerAt ?? rem.nextSendAt) && (
                          <Typography variant="caption" color="textSecondary" className="mt-1">
                            Next trigger: {new Date(rem.nextTriggerAt ?? rem.nextSendAt ?? '').toLocaleString()} (device local) · Schedule: {rem.timeZone || 'UTC'}
                          </Typography>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {isPaymentType && reviewedPaymentReminder(rem,viewerScope) && (
                          <Button
                            variant="primary"
                            size="sm"
                            isLoading={pingMutation.isPending}
                            onClick={() => handlePing(rem)}
                          >
                            Ping Now
                          </Button>
                        )}
                        {['active','paused'].includes(rem.status) && (
                          <Button
                            variant="outline"
                            size="sm"
                            isLoading={completeMutation.isPending}
                            onClick={() =>
                              completeMutation.mutate(rem._id, {
                                onSuccess: () =>
                                  showToast.success('Completed', 'Reminder marked complete.'),
                              })
                            }
                          >
                            Complete
                          </Button>
                        )}
                        <div
                          ref={openMenuId === rem._id ? menuContainerRef : null}
                          className="relative"
                        >
                          <Button
                            variant="outline"
                            size="sm"
                            className="w-9 px-0"
                            aria-label={`More actions for ${rem.title}`}
                            aria-expanded={openMenuId === rem._id}
                            aria-haspopup="menu"
                            disabled={!isOwner||!['active','paused'].includes(rem.status)}
                            onClick={() =>
                              setOpenMenuId((prev) => (prev === rem._id ? null : rem._id))
                            }
                          >
                            <AppIcon name="more-horizontal" size={16} />
                          </Button>
                          {openMenuId === rem._id && (
                            <div
                              role="menu"
                              className="absolute right-0 top-full z-20 mt-1.5 min-w-[144px] rounded-xl border p-1 shadow-lg"
                              style={{
                                backgroundColor: 'var(--token-semantic-colors-surface-raised)',
                                borderColor: 'var(--token-semantic-colors-border-default)',
                              }}
                            >
                              {rem.status !== 'completed' && (
                                <button
                                  type="button"
                                  role="menuitem"
                                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium cursor-pointer transition-colors hover:bg-black/5"
                                  style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                                  onClick={() => {
                                    setOpenMenuId(null);
                                    if (isPaused) {
                                      resumeMutation.mutate(rem._id);
                                    } else {
                                      pauseMutation.mutate(rem._id);
                                    }
                                  }}
                                >
                                  <AppIcon name="clock" size={14} />
                                  <span>{isPaused ? 'Resume' : 'Pause'}</span>
                                </button>
                              )}
                              {isOwner&&!isPaymentType&&['active','paused'].includes(rem.status)&&(
                                <button type="button" role="menuitem" className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium" onClick={()=>{setOpenMenuId(null);setReschedule({item:rem,value:localReminderInput(rem.nextTriggerAt??rem.nextSendAt??'',timeZone),scope:viewerScope});}}>Reschedule</button>
                              )}
                              <button
                                type="button"
                                role="menuitem"
                                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium cursor-pointer transition-colors hover:bg-red-500/10"
                                style={{ color: 'var(--token-semantic-colors-negative)' }}
                                onClick={() => {
                                  setOpenMenuId(null);
                                  handleCancel(rem._id);
                                }}
                              >
                                <AppIcon name="trash-2" size={14} />
                                <span>Remove</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                    </GlassCard>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </div>

      <Modal isOpen={!!reschedule} onClose={()=>setReschedule(null)} title="Reschedule personal reminder" description={'Choose a future time in '+timeZone+'. Paused reminders stay paused.'}>
        {reschedule&&<form className="space-y-3" onSubmit={e=>{e.preventDefault();const next=parseReminderWallTime(reschedule.value,timeZone);if(!next||!reminderScopeMatches(reschedule.scope,currentCollaborationScope())){showToast.warning('Review reminder','Choose a future time in your current account.');return;}rescheduleMutation.mutate({id:reschedule.item._id,nextTriggerAt:next,timeZone,expectedUpdatedAt:reschedule.item.updatedAt,status:reschedule.item.status,scope:reschedule.scope},{onSuccess:()=>{setReschedule(null);showToast.success('Rescheduled','Reminder time saved.');}});}}>
          <Input label={'New first time ('+timeZone+')'} type="datetime-local" value={reschedule.value} onChangeText={value=>setReschedule(prev=>prev?{...prev,value}:null)}/>
          <Button type="submit" isLoading={rescheduleMutation.isPending}>Save schedule</Button>
        </form>}
      </Modal>

      {/* Create Reminder Modal */}
      <Modal
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        title="New Reminder"
        description="Schedule a personal reminder, budget alert, or settlement nudge."
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {(['custom', 'settlement', 'budget'] as const).map((t) => (
              <Button
                key={t}
                type="button"
                size="sm"
                variant={newType === t ? 'primary' : 'outline'}
                onClick={() => setNewType(t)}
              >
                {t.charAt(0).toUpperCase() + t.slice(1)}
              </Button>
            ))}
          </div>

          {newType === 'budget' ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input
                label="Category *"
                placeholder="e.g. Food"
                value={budgetCategory}
                onChangeText={setBudgetCategory}
              />
              <Input
                label="Budget review threshold (%) *"
                type="number"
                min="0"
                max="200"
                value={budgetPercent}
                onChangeText={setBudgetPercent}
              />
            </div>
          ) : (
            <>
              <Input
                label="Title *"
                placeholder="e.g. Collect Goa hotel split"
                value={newTitle}
                onChangeText={setNewTitle}
              />
              <Input
                label="Message *"
                placeholder="Friendly nudge details..."
                value={newMessage}
                onChangeText={setNewMessage}
              />
            </>
          )}

          {newType === 'settlement' && (
            <Input
              label={"Settlement Amount ("+(myTrips.find(t=>(t._id||t.id)===selectedTripId)?.baseCurrency||"select trip")+")"}
              type="number"
              min="1"
              placeholder="e.g. 1500"
              value={settlementAmount}
              onChangeText={setSettlementAmount}
            />
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {newType==='custom'&&<div className="space-y-1.5">
              <label className="block text-xs font-semibold text-text-secondary">
                Frequency
              </label>
              <select
                value={newFrequency}
                onChange={(e) => setNewFrequency(e.target.value)}
                className="w-full rounded-xl border px-3 py-2.5 text-sm"
                style={{
                  borderColor: 'var(--token-semantic-colors-border)',
                  backgroundColor: 'var(--token-semantic-colors-surface)',
                  color: 'var(--token-semantic-colors-text-primary)',
                }}
              >
                {FREQUENCY_OPTIONS.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>}

            {myTrips.length > 0 && (
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-text-secondary">
                  Trip (Optional)
                </label>
                <select
                  value={selectedTripId}
                  onChange={(e) => setSelectedTripId(e.target.value)}
                  className="w-full rounded-xl border px-3 py-2.5 text-sm"
                  style={{
                    borderColor: 'var(--token-semantic-colors-border)',
                    backgroundColor: 'var(--token-semantic-colors-surface)',
                    color: 'var(--token-semantic-colors-text-primary)',
                  }}
                >
                  <option value="">None</option>
                  {myTrips.map((tr) => (
                    <option key={tr._id || tr.id} value={tr._id || tr.id}>
                      {tr.title}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {newType==='custom'&&<div className="space-y-2"><Input label={'First reminder time ('+timeZone+')'} type="datetime-local" value={scheduleTime} onChangeText={setScheduleTime}/>{newFrequency==='custom_days'&&<Input label="Every N days (1–30)" type="number" min="1" max="30" value={customDays} onChangeText={setCustomDays}/>}</div>}
          {newType === 'settlement' && friends.length > 0 && (
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-text-secondary">
                Friend to Remind (Required)
              </label>
              <select
                value={selectedFriendId}
                onChange={(e) => setSelectedFriendId(e.target.value)}
                className="w-full rounded-xl border px-3 py-2.5 text-sm"
                style={{
                  borderColor: 'var(--token-semantic-colors-border)',
                  backgroundColor: 'var(--token-semantic-colors-surface)',
                  color: 'var(--token-semantic-colors-text-primary)',
                }}
              >
                <option value="">Select companion...</option>
                {friends.map((fr) => {
                  const fObj = fr.friend || fr.user;
                  const fId = fr.userId || fObj?._id || fObj?.id || fr._id;
                  if (!fId) return null;
                  const fName =
                    fObj?.displayName ||
                    fObj?.name ||
                    fr.displayName ||
                    fr.name ||
                    fr.email ||
                    'Friend';
                  return (
                    <option key={fId} value={fId}>
                      {fName}
                    </option>
                  );
                })}
              </select>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              isLoading={
                createMutation.isPending ||
                createSettlementMutation.isPending ||
                createBudgetMutation.isPending
              }
            >
              Create Reminder
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
