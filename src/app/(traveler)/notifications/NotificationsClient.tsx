'use client';

import { normalizeNotificationActionUrl, trustedUpdateLink } from '@/lib/trustedUpdateLink';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { formatShortDate } from '@/lib/formatters';
import type { NotificationItem } from '@/api/notifications';
import { settlementsApi } from '@/api/settlements';
import { queryKeys } from '@/hooks/queryKeys';
import { isModernClaimId } from '@/lib/settlementClaimReview';
import {
  useClearAllNotifications,
  useDeleteNotification,
  useDeleteOldNotifications,
  useMarkAllAsRead,
  useMarkAsRead,
  useMarkAsReadByType,
  useNotifications,
  currentNotificationScope,
} from '@/hooks/useNotifications';
import { sameNotificationScope, reviewNotificationDestination, welcomeNotificationLinks, type NotificationPage } from '@/lib/notificationReview';
import { showConfirmDialog } from '@/stores/dialog.store';
import { showToast } from '@/stores/toast.store';
import { FilterBar } from '@/design-system/components/FilterBar';
import { AppIcon, type AppIconName } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import {
  EmptyState,
  RetryErrorState,
} from '@/design-system/components/Feedback';
import { GlassCard } from '@/design-system/components/GlassCard';
import { NotificationGridSkeleton } from './NotificationGridSkeleton';
import { ScrollableTabs } from '@/design-system/components/SegmentedControl';
import { Typography } from '@/design-system/components/Typography';

type FilterType = 'ALL' | 'UNREAD' | 'ACTIONABLE' | 'FINANCE' | 'TRIPS';

const TYPE_ICONS: Record<string, AppIconName> = {
  EXPENSE_ADDED: 'credit-card',
  EXPENSE_UPDATED: 'edit',
  EXPENSE_DELETED: 'trash-2',
  EXPENSE_SPLIT_PAID: 'check-circle',
  SETTLEMENT_REQUEST: 'send',
  SETTLEMENT_COMPLETED: 'check-circle',
  SETTLEMENT_DISPUTED: 'circle-alert',
  SETTLEMENT_CALCULATED: 'pie-chart',
  PAYMENT_REMINDER: 'bell',
  TRIP_FULLY_SETTLED: 'award',
  TRIP_INVITATION: 'mail',
  TRIP_INVITATION_ACCEPTED: 'check',
  TRIP_INVITATION_DECLINED: 'x',
  TRIP_JOIN_REQUEST: 'user-plus',
  TRIP_JOIN_APPROVED: 'check-circle',
  TRIP_JOINED: 'user-check',
  FRIEND_REQUEST: 'user-plus',
  FRIEND_ACCEPTED: 'user-check',
  FRIEND_DECLINED: 'x',
  TRIP_FRIEND_INVITE: 'users',
  TRIP_INVITE: 'users',
  PAYMENT_REVERSED: 'refresh-cw',
  SETTLEMENT_REVERTED: 'refresh-cw',
  BUDGET_WARNING: 'triangle-alert',
  BUDGET_EXCEEDED: 'circle-alert',
  BUDGET_ALERT: 'bell',
  ACHIEVEMENT_UNLOCKED: 'star',
};

function getCategoryName(type: string): 'Finance' | 'Trip' | 'General' {
  if (
    type.includes('EXPENSE') ||
    type.includes('SETTLEMENT') ||
    type.includes('PAYMENT') ||
    type.includes('BUDGET')
  ) {
    return 'Finance';
  }
  if (
    type.includes('TRIP') ||
    type.includes('STOP') ||
    type.includes('FRIEND')
  ) {
    return 'Trip';
  }
  return 'General';
}

function formatNotifTime(dateStr: string): string {
  try {
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return '';
    const now = new Date();
    if (d.toDateString() === now.toDateString()) {
      return d.toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
      });
    }
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
    return formatShortDate(dateStr);
  } catch {
    return '';
  }
}

export function NotificationsClient() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [activeFilter, setActiveFilter] = useState<FilterType>('ALL');
  const [page,setPage]=useState(1);
  const [actionInProgressId, setActionInProgressId] = useState<string | null>(null);
  const { data, isLoading, isError, error, refetch, isFetching, scope:viewerScope, listKey } =
    useNotifications({ page, limit: 50, ...(activeFilter==='UNREAD'?{unreadOnly:true}:{}) });
  const { mutate: markAsRead } = useMarkAsRead();
  const { mutate: markAllAsRead, isPending: isMarkingAllRead } = useMarkAllAsRead();
  const { mutate: markAsReadByType, isPending: isMarkingByType } = useMarkAsReadByType();
  const { mutate: deleteNotification } = useDeleteNotification();
  const { mutate: clearAllNotifications, isPending: isClearingAll } = useClearAllNotifications();
  const { mutate: deleteOldNotifications, isPending: isDeletingOld } = useDeleteOldNotifications();
  const notifications = useMemo(() => data?.notifications ?? [], [data]);
  const unreadCount = data?.unreadCount;
  const currentScope=()=>sameNotificationScope(viewerScope,currentNotificationScope());
  const isActionableItem=(item:NotificationItem)=>!!reviewNotificationDestination(item);
  const resolveNotificationLocally=(notificationId:string,claimStatus:'confirmed'|'rejected')=>{
    if(!currentScope())return;
    queryClient.setQueryData<NotificationPage<NotificationItem>>(listKey,old=>old?{...old,notifications:old.notifications.map(n=>n._id===notificationId&&n.userId===viewerScope.userId?{...n,isActionable:false,actionButtons:[],data:{...n.data,claimStatus}}:n)}:old);
    for(const key of ['notifications','dashboard','settlements','ledger','trips','expenses'])void queryClient.invalidateQueries({queryKey:[key]});
  };

  const isAlreadyHandledError = (err: unknown): boolean => {
    const status = (err as { response?: { status?: number }; status?: number })?.response?.status
      ?? (err as { status?: number })?.status;
    return status === 400 || status === 404 || status === 409;
  };

  const actionableCount = useMemo(
    () => notifications.filter(isActionableItem).length,
    [notifications],
  );

  const filtered = useMemo(() => {
    return notifications.filter((item) => {
      if (activeFilter === 'UNREAD') return !item.isRead;
      if (activeFilter === 'ACTIONABLE') return isActionableItem(item);
      if (activeFilter === 'FINANCE') return getCategoryName(item.type) === 'Finance';
      if (activeFilter === 'TRIPS') return getCategoryName(item.type) === 'Trip';
      return true;
    });
  }, [notifications, activeFilter]);

  const filterTabs = useMemo(
    () => [
      { key: 'ALL' as const, label: 'All', count: activeFilter==='UNREAD'?undefined:data?.pagination.total },
      { key: 'UNREAD' as const, label: 'Unread', count: unreadCount },
      { key: 'ACTIONABLE' as const, label: 'Needs review (page)', count: data?actionableCount:undefined },
      { key: 'FINANCE' as const, label: 'Finance' },
      { key: 'TRIPS' as const, label: 'Trips' },
    ],
    [activeFilter, data, unreadCount, actionableCount],
  );

  const handleAction = async (item:NotificationItem,action:string) => {
    if(!currentScope()||isFetching||isError||!notifications.some(n=>n._id===item._id&&n.userId===viewerScope.userId))return;
    const route=reviewNotificationDestination(item);
    if(!route){handleNavigateNotification(item);return;}
    const payload=item.data||{},tripId=payload.tripId,transactionId=payload.transactionId,claimId=payload.claimId;
    if(action!=='confirm_payment'&&action!=='reject_payment'){router.push(route);return;}
    if(typeof tripId!=='string'||typeof transactionId!=='string'||!isModernClaimId(claimId)){router.push(route);return;}
    setActionInProgressId(item._id);
    try{
      const latest=await refetch();
      if(!currentScope())return;
      const fresh=latest.data?.notifications.find(n=>n._id===item._id&&n.userId===viewerScope.userId&&n.data?.tripId===tripId&&n.data?.transactionId===transactionId&&n.data?.claimId===claimId);
      if(latest.isError||!fresh||!reviewNotificationDestination(fresh)||!fresh.actionButtons?.some(b=>b.action===action)){
        showToast.info('Review latest claim','Open the settlement to review the current transfer.');router.push(route);return;
      }
      const response=action==='confirm_payment'
        ?await settlementsApi.confirmTransaction(tripId,transactionId,undefined,claimId as string)
        :await settlementsApi.rejectPayment(tripId,transactionId,'Payment not received',claimId as string);
      if(!currentScope())return;
      if(response.success!==true)throw new Error('The current claim action was not confirmed.');
      resolveNotificationLocally(item._id,action==='confirm_payment'?'confirmed':'rejected');
      showToast.success('Claim action processed','Review the current settlement for the resulting balance.');
    }catch(err){
      if(!currentScope())return;
      if(isAlreadyHandledError(err)){await refetch();showToast.info('Review latest claim','The current result could not be confirmed.');}
      else showToast.fromError(err,'Claim action not confirmed');
    }finally{if(currentScope())setActionInProgressId(null);}
  };

  const handleNavigateNotification = (item: NotificationItem) => {
    if(!currentScope()||item.userId!==viewerScope.userId)return;
    if(item.type==='TRIP_INVITATION'||item.type==='TRIP_JOIN_REQUEST'){
      router.push(item.type==='TRIP_INVITATION'?'/invitations':'/requests');return;
    }
    const payload = (item.data || {}) as Record<string, string | undefined>;
    if (['SYSTEM_UPDATE', 'APP_UPDATE'].includes(item.type.toUpperCase())) {
      const raw = item.actionUrl || payload.actionUrl || payload.url;
      const link = trustedUpdateLink(raw);
      if (link) window.open(link, '_blank', 'noopener,noreferrer');
      else if (raw && raw !== '/notifications') showToast.warning('Unverified update link', 'Use the official Wakeru download page instead.');
      return;
    }
    const actionUrl = normalizeNotificationActionUrl(
      item.actionUrl || payload.actionUrl || payload.url,
    );
    if (actionUrl) {
      router.push(actionUrl);
      return;
    }
    if (
      item.type.includes('SETTLEMENT') ||
      item.type.includes('PAYMENT') ||
      (payload.settlementId && payload.tripId)
    ) {
      router.push(payload.tripId ? `/settlements/${payload.tripId}` : '/settlements');
      return;
    }
    if (payload.expenseId) {
      router.push(`/expenses/${payload.expenseId}`);
      return;
    }
    if (payload.bookingId) {
      router.push(`/bookings/${payload.bookingId}`);
      return;
    }
    if (payload.tripId) {
      router.push(`/trips/${payload.tripId}`);
      return;
    }
    if (
      item.type === 'FRIEND_REQUEST' ||
      item.type === 'FRIEND_ACCEPTED' ||
      item.type === 'FRIEND_DECLINED' ||
      item.type === 'TRIP_FRIEND_INVITE' ||
      item.type === 'TRIP_INVITE'
    ) {
      router.push('/friends');
    }
  };

  const handleClearAll = () => {
    showConfirmDialog({
      title: 'Clear All',
      message: 'Delete all notifications from your feed?',
      confirmLabel: 'Clear All',
      destructive: true,
      onConfirm: () => {
        if(currentScope())clearAllNotifications(viewerScope);
      },
    });
  };

  const handleMarkFirstTypeRead = () => {
    const firstUnread = filtered.find((item) => !item.isRead && item.type);
    if (!firstUnread) return;
    markAsReadByType({type:firstUnread.type,scope:viewerScope}, {
      onSuccess: () =>
        showToast.success('Marked Read', `Marked ${firstUnread.type} alerts as read.`),
      onError: (err) => showToast.fromError(err, 'Failed to mark type as read'),
    });
  };

  const handleDeleteOld = () => {
    showConfirmDialog({
      title: 'Clean Old Notifications?',
      message: 'Remove notifications older than 30 days to keep your feed tidy?',
      confirmLabel: 'Clean 30d+ Alerts',
      onConfirm: () => {
        if(!currentScope())return;
        deleteOldNotifications({days:30,scope:viewerScope}, {
          onSuccess: () => showToast.success('Cleaned', 'Removed notifications older than 30 days.'),
          onError: (err) => showToast.fromError(err, 'Cleanup failed'),
        });
      },
    });
  };

  const statsTotal=data?.pagination.total,statsUnread=unreadCount;
  const showLoading=isLoading||(!data&&isFetching&&!isError);

  return (
    <div className="w-full min-w-0 space-y-4 lg:flex lg:h-[calc(100dvh-7.5rem)] lg:flex-col lg:overflow-hidden">
      <GlassCard
        variant="medium"
        padding="md"
        pattern="header"
        patternDensity="subtle"
        className="flex shrink-0 flex-wrap items-center justify-between gap-4 rounded-2xl sm:px-5"
      >
        <div className="space-y-1">
          <Typography variant="h1" weight="bold" color="textPrimary">
            Notifications
          </Typography>
          <div className="flex flex-wrap items-center gap-2">
            <Typography variant="bodySm" color="textSecondary">
              {statsUnread===undefined?(showLoading?'Loading notification counts…':'Notification counts unavailable'):statsUnread>0?`${statsUnread} unread update${statsUnread===1?'':'s'}`:'No unread notifications'}
            </Typography>
            {statsTotal!==undefined&&<Badge variant="neutral" size="sm" label={`${statsTotal} ${activeFilter==='UNREAD'?'unread':'total'}`} />}
            {data&&<Typography variant="caption" color="textTertiary">Checked {formatNotifTime(data.asOf)}</Typography>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            loading={isFetching}
            onClick={() => {
              void refetch();
              void queryClient.invalidateQueries({
                queryKey: queryKeys.notifications.unreadCount,
              });
              void queryClient.invalidateQueries({
                queryKey: queryKeys.notifications.stats,
              });
            }}
            leftIcon={<AppIcon name="refresh-cw" size={16} />}
          >
            Refresh
          </Button>
          {filtered.some((n) => !n.isRead && n.type) ? (
            <Button
              variant="outline"
              size="sm"
              loading={isMarkingByType}
              onClick={handleMarkFirstTypeRead}
            >
              Mark Group Read
            </Button>
          ) : null}
          {(unreadCount??0) > 0 ? (
            <Button
              variant="secondary"
              size="sm"
              loading={isMarkingAllRead}
              onClick={() => markAllAsRead(viewerScope)}
              leftIcon={<AppIcon name="check" size={16} />}
            >
              Mark All Read
            </Button>
          ) : null}
          {notifications.length > 0 ? (
            <>
              <Button
                variant="outline"
                size="sm"
                loading={isDeletingOld}
                onClick={handleDeleteOld}
              >
                Clean Old (30d)
              </Button>
              <Button
                variant="outline"
                size="sm"
                loading={isClearingAll}
                onClick={handleClearAll}
                leftIcon={<AppIcon name="trash-2" size={16} />}
              >
                Clear All
              </Button>
            </>
          ) : null}
        </div>
      </GlassCard>

      <div className="shrink-0">
        <FilterBar activeFilterCount={Number(activeFilter !== 'ALL')} onResetFilters={() => {setActiveFilter('ALL');setPage(1);}}>
        <ScrollableTabs
          tabs={filterTabs}
          activeKey={activeFilter}
          onChange={key=>{setActiveFilter(key);setPage(1);}}
          size="sm"
          ariaLabel="Filter notifications"
        />
        </FilterBar>
      </div>

      <div className="min-w-0 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1">
        {showLoading ? (
          <NotificationGridSkeleton />
        ) : isError ? (
          <RetryErrorState
            title="Unable to load notifications"
            message={
              error instanceof Error
                ? error.message
                : 'Please try again in a moment.'
            }
            onRetry={() => void refetch()}
            isRetrying={isFetching}
          />
        ) : !data ? (
          <EmptyState icon="bell" title="Notification data unavailable" description="Current notification records could not be verified. Refresh when the current account is available." />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon="bell"
            title="No notifications"
            description={
              activeFilter === 'ALL'
                ? 'New trip invites, split alerts, and settlement updates will appear here.'
                : 'No matching notifications on this page. Review other pages if available.'
            }
            actionLabel={activeFilter !== 'ALL' ? 'Show All' : undefined}
            onAction={activeFilter !== 'ALL' ? () => setActiveFilter('ALL') : undefined}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 pb-1">
            {filtered.map((item) => {
              const iconName = TYPE_ICONS[item.type] || 'bell';
              const busy = actionInProgressId === item._id;
              const customButtons = item.actionButtons;

              return (
                <GlassCard
                  key={item._id}
                  variant="medium"
                  padding="md"
                  className="space-y-3"
                >
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => handleNavigateNotification(item)}
                    className="flex min-w-0 flex-1 items-start gap-3 text-left cursor-pointer"
                  >
                    <div
                      className="inline-flex items-center justify-center rounded-xl p-2 shrink-0"
                      style={{
                        backgroundColor: item.isRead
                          ? 'var(--token-semantic-colors-surface-sunken)'
                          : 'var(--token-semantic-colors-interaction-primary-soft)',
                        color: item.isRead
                          ? 'var(--token-semantic-colors-text-secondary)'
                          : 'var(--token-semantic-colors-interaction-primary-default)',
                      }}
                    >
                      <AppIcon name={iconName} size={18} />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Typography variant="bodySm" weight="bold" color="textPrimary">
                          {item.title}
                        </Typography>
                        {!item.isRead ? <Badge variant="info" label="New" /> : null}
                        {(() => {
                          const cs = String(
                            (item.data as Record<string, unknown> | undefined)?.claimStatus || '',
                          ).toLowerCase();
                          if (cs === 'withdrawn') return <Badge variant="neutral" label="Withdrawn" />;
                          if (cs === 'confirmed') return <Badge variant="success" label="Confirmed" />;
                          if (cs === 'rejected') return <Badge variant="danger" label="Rejected" />;
                          if (cs === 'superseded') return <Badge variant="neutral" label="Superseded" />;
                          return null;
                        })()}
                      </div>
                      <Typography variant="caption" color="textSecondary">
                        {item.message}
                      </Typography>
                      <Typography variant="caption" color="textTertiary">
                        {formatNotifTime(item.createdAt)}
                      </Typography>
                    </div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    {!item.isRead ? (
                      <button
                        type="button"
                        onClick={() => markAsRead({id:item._id,scope:viewerScope})}
                        aria-label="Mark as read"
                        className="p-1.5 rounded-lg cursor-pointer"
                        style={{ color: 'var(--token-semantic-colors-interaction-primary-default)' }}
                      >
                        <AppIcon name="check" size={16} />
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => deleteNotification({id:item._id,scope:viewerScope})}
                      aria-label="Delete notification"
                      className="p-1.5 rounded-lg cursor-pointer"
                      style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                    >
                      <AppIcon name="trash-2" size={16} />
                    </button>
                  </div>
                </div>

                {isActionableItem(item)&&!isFetching?(
                  ['SETTLEMENT_REQUEST','PAYMENT_REMINDER'].includes(item.type)&&Array.isArray(customButtons)?(
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {customButtons.filter(btn=>btn.action==='confirm_payment'||btn.action==='reject_payment').map((btn,idx)=>(
                        <Button key={idx} variant={idx===0?'primary':'outline'} size="sm" loading={busy} disabled={busy} onClick={()=>void handleAction(item,btn.action!)}>{btn.label||'Review payment'}</Button>
                      ))}
                      <Button variant="outline" size="sm" disabled={busy} onClick={()=>void handleAction(item,'review')}>Review transfer</Button>
                    </div>
                  ):(<Button variant="primary" size="sm" disabled={busy} onClick={()=>void handleAction(item,'review')}>Review Request</Button>)
                ):null}
                {welcomeNotificationLinks(item).length>0&&<div className="flex flex-wrap gap-2">{welcomeNotificationLinks(item).map(link=><Button key={link.action} size="sm" variant="outline" onClick={()=>{if(currentScope())router.push(link.route);}}>{link.label}</Button>)}</div>}
                </GlassCard>
              );
            })}
          </div>
        )}
      </div>
      {data&&(data.pagination.pages>1||page>1)&&<div className="flex shrink-0 items-center justify-between gap-2" aria-label="Notification pages">
        <Button size="sm" variant="outline" disabled={page===1||isFetching} onClick={()=>setPage(p=>Math.max(1,p-1))}>Previous</Button>
        <Typography variant="caption" color="textSecondary">Page {page} of {Math.max(1,data.pagination.pages)} · {data.notifications.length} shown</Typography>
        <Button size="sm" variant="outline" disabled={!data.pagination.hasMore||isFetching} onClick={()=>setPage(p=>p+1)}>Next</Button>
      </div>}
    </div>
  );
}
