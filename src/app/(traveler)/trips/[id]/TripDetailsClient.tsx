'use client';

import { verifiedPackingReadiness } from '@/lib/plannerPackingScope';
import React, { useMemo, useState } from 'react';
import { captureInvitationReview } from '@/hooks/useInvitations';
import { getActiveQueryScope } from '@/lib/queryScope';
import { settlementDisplayStatus } from '@/lib/settlementDisplayStatus';
import { joinRequesterName } from '@/lib/joinRequester';
import { hasCompleteOverviewExpensePages } from './tripOverviewSnapshot';
import { useRouter } from 'next/navigation';
import { TripChat } from './TripChat';
import { useAuth } from '@/features/auth/AuthContext';
import { useInfiniteTripExpenses } from '@/hooks/useExpenses';
import {
  useApproveJoinRequest,
  usePendingJoinRequests,
  useRejectJoinRequest,
} from '@/hooks/useJoinRequests';
import {
  useCalculateSettlement,
  useSettlement,
} from '@/hooks/useSettlements';
import {
  useTravelPlan,
  useTravelPlanOverview,
} from '@/hooks/useTravelPlan';
import {
  useAddTripMember,
  useArchiveTrip,
  useGenerateInvite,
  useRevokeInvite,
  useTrip,
  useTripSpendReconciliation,
  useTripMembers,
  useUnarchiveTrip,
} from '@/hooks/useTrips';
import { useSearchUsers } from '@/hooks/useUsers';
import { useDebounce } from '@/hooks/useDebounce';
import { formatCurrency, formatDateRange, getInitials } from '@/lib/formatters';
import { resolveCountryName } from '@/constants/countries';
import { copyToClipboard, shareContent } from '@/lib/share';
import { getTripCoverImage } from '@/lib/tripImage';
import {
  isUserTripAdmin,
  isUserTripEditor,
  isUserTripOwner,
  resolveMemberEffectiveRole,
} from '@/lib/tripPermissions';
import {
  buildTripTextReport,
  downloadTripReportFile,
  printTripReportPdf,
  type TripReportOptions,
} from '@/lib/tripReport';
import { showConfirmDialog } from '@/stores/dialog.store';
import { showToast } from '@/stores/toast.store';
import { BackgroundPattern } from '@/components/background-patterns';
import { PublishBlueprintModal } from '@/components/community/PublishBlueprintModal';
import { TravelPlanWorkspace } from './TravelPlanWorkspace';
import { SpendReconciliationPanel } from './SpendReconciliationPanel';
import { GroupFinancialTimelinePanel } from './GroupFinancialTimelinePanel';
import { mayRetainPlannerDraft } from './bookingScheduleOwnership';
import { TripExpenseTimeline } from './TripExpenseTimeline';
import { TripOverviewDashboard } from './TripOverviewDashboard';
import { TripStopsSection } from './TripStopsSection';
import {
  formatTripHeaderDestinations,
  getRealDestinationStops,
  getStopDisplayLabel,
  isPlaceholderStop,
} from './tripDestinationUtils';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import {
  EmptyState,
  RetryErrorState,
  Skeleton,
} from '@/design-system/components/Feedback';
import { GlassCard } from '@/design-system/components/GlassCard';
import { Input } from '@/design-system/components/Input';
import { Modal } from '@/design-system/components/Modal';
import { Avatar, AvatarGroup } from '@/design-system/components/Primitives';
import { ScrollableTabs } from '@/design-system/components/SegmentedControl';
import { Typography } from '@/design-system/components/Typography';

type TripTabId =
  | 'Overview'
  | 'Planner'
  | 'Expenses'
  | 'Stops'
  | 'Members'
  | 'Settle'
  | 'Chat'
  | 'Explore';

const TABS: Array<{ key: TripTabId; label: string }> = [
  { key: 'Overview', label: 'Overview' },
  { key: 'Planner', label: 'Planner' },
  { key: 'Expenses', label: 'Expenses' },
  { key: 'Stops', label: 'Stops' },
  { key: 'Members', label: 'Members' },
  { key: 'Settle', label: 'Settle' },
  { key: 'Explore', label: 'Explore' },
  ...(process.env.NEXT_PUBLIC_CONNECT_QA === 'true' ? [{ key: 'Chat' as const, label: 'Chat' }] : []),
];

const OPEN_SETTLEMENT_STATUSES = new Set(['pending', 'initiated', 'disputed']);

function isOpenSettlement(status: unknown): boolean {
  return OPEN_SETTLEMENT_STATUSES.has(String(status || '').toLowerCase());
}

function settlementStatusVariant(
  status: string,
): 'success' | 'warning' | 'danger' | 'neutral' {
  const normalized = status.toLowerCase();
  if (normalized === 'confirmed') return 'success';
  if (normalized === 'pending' || normalized === 'initiated') return 'warning';
  if (normalized === 'disputed' || normalized === 'rejected') return 'danger';
  return 'neutral';
}

export function TripDetailsClient({ tripId }: { tripId: string }) {
  const router = useRouter();
  const { user, isAuthenticated, isInitialized } = useAuth();
  const [activeTab, setActiveTab] = useState<TripTabId>('Overview');
  const [addMemberModal, setAddMemberModal] = useState(false);
  const [moreToolsOpen, setMoreToolsOpen] = useState(false);
  const [publishBlueprintOpen, setPublishBlueprintOpen] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportGate,setReportGate]=useState<{request:symbol|null;proof:string|null;refreshing:boolean}>({request:null,proof:null,refreshing:false});
  const reportProof=reportGate.proof;
  const reportRefreshing=reportGate.refreshing;
  const reconciliation = useTripSpendReconciliation(tripId, activeTab === 'Expenses' || reportModalOpen);
  const [memberQuery, setMemberQuery] = useState('');
  const debouncedQuery = useDebounce(memberQuery, 300);

  const {
    data: trip,
    isPlaceholderData: tripPlaceholder,
    isFetching: tripFetching,
    isLoading,
    isError,
    error,
    refetch,
  } = useTrip(tripId);
  const {
    data: expensesData,
    isLoading: expensesLoading,
    isFetching: expensesFetching,
    isPlaceholderData: expensesPlaceholder,
    isError: expensesError,
    error: expensesErrObj,
    refetch: refetchExpenses,
    hasNextPage: hasMoreExpenses,
    fetchNextPage: fetchMoreExpenses,
    isFetchingNextPage: isFetchingMoreExpenses,
  } = useInfiniteTripExpenses(tripId);
  const {
    data: settlementData,
    isLoading: settlementLoading,
    isFetching: settlementFetching,
    isError: settlementError,
    error: settlementErrObj,
    refetch: refetchSettlement,
  } = useSettlement(tripId, {
    enabled: activeTab === 'Settle' || activeTab === 'Overview' || reportModalOpen,
  });
  const { data: travelPlanOverview } = useTravelPlanOverview(tripId, {
    enabled:
      activeTab !== 'Planner' && Boolean(trip) && !trip?.planningSummary,
  });
  const {
    data: travelPlan,
    isPlaceholderData: planPlaceholder,
    isLoading: travelPlanLoading,
    isError: travelPlanError,
    error: travelPlanErrObj,
    refetch: refetchTravelPlan,
  } = useTravelPlan(tripId, { enabled: activeTab === 'Planner' });
  const {
    data: membersPayload,
    isLoading: membersLoading,
    isError: membersError,
    error: membersErrObj,
    refetch: refetchMembers,
  } = useTripMembers(tripId, {
    enabled: activeTab === 'Members',
  });
  const {
    data: searchedUsers = [],
    isLoading: searchLoading,
    isFetching: searchFetching,
    isError: searchError,
    error: searchErrObj,
    refetch: refetchSearchUsers,
  } = useSearchUsers(debouncedQuery, 0);

  // Keep trip summary + header Travelers count synchronized when Members list changes
  const membersPayloadCount = membersPayload?.members?.length;
  const tripMembersCount = trip?.members?.length;
  React.useEffect(() => {
    if (
      typeof membersPayloadCount === 'number' &&
      typeof tripMembersCount === 'number' &&
      membersPayloadCount !== tripMembersCount
    ) {
      void refetch();
    }
  }, [membersPayloadCount, tripMembersCount, refetch]);

  const isOwner = useMemo(() => isUserTripOwner(trip, user), [trip, user]);
  const isAdmin = useMemo(() => isUserTripAdmin(trip, user), [trip, user]);
  const canEdit = useMemo(() => isUserTripEditor(trip, user), [trip, user]);
  const retainPlannerDraft = travelPlanError && mayRetainPlannerDraft({
    error: travelPlanErrObj,
    authenticated: isAuthenticated && isInitialized && Boolean(user),
    canEdit,
    tripId,
    tripRecordId: trip?._id || trip?.id,
    planTripId: travelPlan?.tripId,
    placeholder: tripPlaceholder || planPlaceholder,
  });
  const { data: joinRequests = [], isError: joinRequestsError, refetch: refetchJoinRequests } = usePendingJoinRequests(
    tripId,
    isAdmin && ((trip?.pendingJoinRequestsCount ?? 1) > 0 || activeTab === 'Members'),
  );
  const workspaceRef = React.useRef<HTMLDivElement | null>(null);
  const tripPageRef = React.useRef<HTMLDivElement | null>(null);

  const focusTab = (tab: TripTabId) => {
    setActiveTab(tab);
    if (typeof window !== 'undefined') {
      requestAnimationFrame(() => {
        (tab === 'Overview' ? tripPageRef.current : workspaceRef.current)?.scrollIntoView({ behavior: 'auto', block: 'start' });
      });
    }
  };

  const archiveMutation = useArchiveTrip();
  const unarchiveMutation = useUnarchiveTrip();
  const generateInviteMutation = useGenerateInvite();
  const revokeInviteMutation = useRevokeInvite();
  const addMemberMutation = useAddTripMember();
  const approveJoinMutation = useApproveJoinRequest(tripId);
  const rejectJoinMutation = useRejectJoinRequest(tripId);
  const calcSettlementMutation = useCalculateSettlement();

  const expenses = useMemo(
    () => expensesData?.pages.flatMap((p) => p?.expenses ?? p?.items ?? []) ?? [],
    [expensesData],
  );
  const members = useMemo(
    () =>
      membersPayload?.members?.length ? membersPayload.members : (trip?.members ?? []),
    [membersPayload, trip],
  );

  if (isLoading && !trip) {
    return (
      <div className="space-y-5">
        <Skeleton height={200} />
        <Skeleton height={48} />
        <Skeleton height={240} />
      </div>
    );
  }

  if (isError || !trip) {
    return (
      <RetryErrorState
        title="Could not load trip"
        message={
          error instanceof Error
            ? error.message
            : 'Please check your connection and try again.'
        }
        onRetry={() => void refetch()}
      />
    );
  }

  const baseCurrency = trip.baseCurrency || 'INR';
  const inviteCodeStr =
    typeof trip.inviteCode === 'string'
      ? trip.inviteCode
      : trip.inviteCode?.code || '';
  const stops = trip.stops ?? [];
  const avatars = members
    .map((m) => m.photoURL || m.avatar || m.avatarUrl || '')
    .filter(Boolean);

  const getParticipantName = (party: unknown): string => {
    if (typeof party === 'object' && party !== null) {
      const obj = party as { displayName?: string; name?: string };
      return obj.displayName || obj.name || 'Member';
    }
    if (typeof party === 'string') {
      const found = members.find((m) => m.userId === party || m.id === party);
      return found?.displayName || found?.name || 'Member';
    }
    return 'Member';
  };

  const settlementReady = Array.isArray(settlementData?.settlement?.transactions);
  const settlementStatus = settlementDisplayStatus(
    settlementData?.settlement?.transactions,
    settlementFetching || settlementLoading || calcSettlementMutation.isPending,
    settlementError,
    Boolean(settlementData?.settlement?.isStale),
  );
  const settlementUnavailable = settlementStatus === 'unavailable';
  const settlementTransactions = settlementData?.settlement?.transactions ?? [];
  const pendingSettlements = settlementTransactions.filter((transaction) =>
    isOpenSettlement(transaction.status),
  );
  const pendingSettlementsCount = pendingSettlements.length;
  const pendingSettlementAmount = pendingSettlements.reduce(
    (total, transaction) =>
      total + (transaction.amountBase ?? transaction.amount ?? 0),
    0,
  );

  const handleCopyInvite = async () => {
    if (!inviteCodeStr) return;
    const ok = await copyToClipboard(inviteCodeStr);
    if (ok) {
      showToast.success('Invite Code Copied', inviteCodeStr);
    }
  };

  const handleShareInvite = async () => {
    const url =
      typeof window !== 'undefined' && inviteCodeStr
        ? `${window.location.origin}/trips/join/${inviteCodeStr}`
        : undefined;
    const res = await shareContent({
      title: `Join ${trip.title} on Wakeru`,
      text: inviteCodeStr
        ? `Join my trip "${trip.title}" on Wakeru with code ${inviteCodeStr}`
        : `Join my trip "${trip.title}" on Wakeru`,
      url,
    });
    if (res.copied) {
      showToast.success('Invite Link Copied', 'Share it with your group.');
    }
  };

  // Export is an explicitly refreshed, read-only snapshot. A failed current
  // membership request must not unlock a cached trip. Request sequences fence
  // overlapping open/refresh actions and account/region changes.
  const refreshReport = async () => {
    const request=Symbol('trip-report');
    setReportGate({request,proof:null,refreshing:true});
    const expected=getActiveQueryScope();
    const token=JSON.stringify([expected.userId,expected.region,tripId]);
    const aliases=[user?._id,user?.id,user?.firebaseUid].filter(Boolean);
    const results=await Promise.allSettled([refetch(),refetchExpenses(),refetchSettlement(),reconciliation.refetch()]);
    const active=getActiveQueryScope(),first=results[0];
    const fresh=first.status==='fulfilled'&&!first.value.isError?first.value.data:null;
    const verified=expected.userId!=='anon'&&active.userId===expected.userId&&active.region===expected.region&&
      fresh&&(fresh._id||fresh.id)===tripId&&fresh.members?.some(member=>member.isActive===true&&aliases.includes(member.userId));
    setReportGate(current=>current.request===request?{request,proof:verified?token:null,refreshing:false}:current);
  };
  const openReport=()=>{setReportModalOpen(true);void refreshReport();};
  const reportScope = getActiveQueryScope();
  const reportScopeReady = isAuthenticated && isInitialized && Boolean(user) &&
    reportScope.userId !== 'anon' && reportScope.userId === user?._id &&
    !tripPlaceholder && (trip._id || trip.id) === tripId &&
    reportProof === JSON.stringify([reportScope.userId,reportScope.region,tripId]);
  const reportLoading = reportRefreshing || tripFetching || expensesLoading || expensesFetching ||
    settlementLoading || settlementFetching || calcSettlementMutation.isPending ||
    reconciliation.state.status === 'loading';
  const reportCanShare = Boolean(reportScopeReady && !reportLoading);
  const reportOptions: TripReportOptions = {
    settlement: reportScopeReady && settlementStatus === 'ready' ? settlementData?.settlement : null,
    reconciliation: reportScopeReady ? reconciliation.state : {status:'unavailable'},
    expenseCoverage: !reportScopeReady || expensesLoading || expensesFetching || expensesError || expensesPlaceholder ? 'unavailable'
      : hasCompleteOverviewExpensePages(expensesData?.pages,tripId) ? 'complete' : 'partial',
  };
  const reportAllowed = (): boolean => {
    const currentScope = getActiveQueryScope();
    return reportCanShare && currentScope.userId === reportScope.userId && currentScope.region === reportScope.region;
  };
  const reportText = reportScopeReady && !reportLoading ? buildTripTextReport(trip,expenses,reportOptions) : '';


  const handlePrintPdfReport = () => {
    if (!reportAllowed()) return;
    const started = printTripReportPdf(trip, expenses, reportOptions);
    if (!started) {
      downloadTripReportFile(trip, expenses, reportOptions);
      showToast.info(
        'Report Downloaded',
        'Browser print was unavailable, so the printable HTML report was downloaded instead.',
      );
      return;
    }
    setReportModalOpen(false);
  };

  const handleDownloadReport = () => {
    if (!reportAllowed()) return;
    downloadTripReportFile(trip, expenses, reportOptions);
    showToast.success('Report Downloaded', 'Open the downloaded file to print or archive.');
    setReportModalOpen(false);
  };

  const handleCopyTextReport = async () => {
    if (!reportAllowed()) return;
    const ok = await copyToClipboard(buildTripTextReport(trip, expenses, reportOptions));
    if (ok) {
      showToast.success('Report Copied', 'Trip text report copied to clipboard.');
      setReportModalOpen(false);
    } else {
      showToast.warning(
        'Clipboard Blocked',
        'Copy failed due to browser permissions. You can select and copy the text summary below.',
      );
    }
  };

  const handleShareTextReport = async () => {
    if (!reportAllowed()) return;
    const res = await shareContent({
      title: `${trip.title} — Trip Report`,
      text: buildTripTextReport(trip, expenses, reportOptions),
    });
    if (res.copied) {
      showToast.success('Report Copied', 'Trip text report copied to clipboard.');
    }
    setReportModalOpen(false);
  };

  const handleArchiveToggle = () => {
    if (trip.isArchived) {
      void unarchiveMutation.mutateAsync(tripId);
      return;
    }
    showConfirmDialog({
      title: 'Archive Trip',
      message: 'Move this trip to archived trips?',
      confirmLabel: 'Archive',
      onConfirm: () => {
        void archiveMutation.mutateAsync(tripId);
      },
    });
  };

  return (
    <div ref={tripPageRef} className="min-w-0 space-y-4 scroll-mt-4">
      {activeTab === 'Overview' ? (
        <>
          {/* Hero Banner */}
          <GlassCard data-testid="trip-overview-cover" padding="none" className="overflow-hidden">
        <div className="relative h-[330px] w-full sm:h-[380px]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={getTripCoverImage(trip)}
            alt={trip.title}
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(8,16,22,0.38) 0%, transparent 38%, rgba(8,16,22,0.56) 100%)',
            }}
          />
          <div className="absolute inset-x-4 top-4 flex items-center justify-between sm:inset-x-6 sm:top-6">
            <Button
              variant="glass"
              size="sm"
              onClick={() => router.push('/trips')}
              leftIcon={<AppIcon name="arrow-left" size={16} />}
              style={{ borderRadius: 'var(--token-semantic-radii-pill)' }}
            >
              Trips
            </Button>
            <div className="flex items-center gap-2">
              {isAdmin ? (
                <Button
                  variant="glass"
                  size="sm"
                  onClick={() => router.push(`/trips/${tripId}/settings`)}
                  leftIcon={<AppIcon name="settings" size={16} />}
                  style={{ borderRadius: 'var(--token-semantic-radii-pill)' }}
                >
                  Settings
                </Button>
              ) : null}
              {isOwner ? (
                <Button
                  variant="glass"
                  size="sm"
                  onClick={handleArchiveToggle}
                  style={{ borderRadius: 'var(--token-semantic-radii-pill)' }}
                >
                  {trip.isArchived ? 'Restore' : 'Archive'}
                </Button>
              ) : null}
            </div>
          </div>

          <section
            aria-label={`${trip.title} trip summary`}
            className="absolute inset-x-3 bottom-3 isolate overflow-hidden rounded-[24px] border p-4 shadow-xl backdrop-blur-xl sm:inset-x-5 sm:bottom-5 sm:p-5"
            style={{
              borderColor: 'rgba(255,255,255,0.6)',
              backgroundColor:
                'color-mix(in oklab, var(--token-semantic-colors-surface-raised) 76%, transparent)',
              boxShadow: '0 12px 40px rgba(0,0,0,0.2)',
            }}
          >
            <BackgroundPattern
              variant="card"
              density="subtle"
              className="absolute inset-0 -z-10"
            />
            <div
              aria-hidden="true"
              className="mx-auto mb-3 h-1 w-9 rounded-full"
              style={{
                backgroundColor: 'var(--token-semantic-colors-border-strong)',
              }}
            />
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                  <Badge
                    variant={trip.status === 'active' ? 'success' : 'neutral'}
                    label={trip.status || 'planning'}
                  />
                  <Badge variant="neutral" label={baseCurrency} />
                </div>
                <Typography variant="h2" weight="bold" color="textPrimary">
                  {trip.title}
                </Typography>
                <div className="mt-1 flex items-center gap-1.5">
                  <AppIcon
                    name="calendar"
                    size={14}
                    color="var(--token-semantic-colors-text-tertiary)"
                  />
                  <Typography variant="caption" color="textSecondary">
                    {formatDateRange(trip.startDate, trip.endDate)}
                  </Typography>
                </div>
              </div>
              {avatars.length > 0 ? (
                <div
                  className="shrink-0 rounded-full border p-1"
                  style={{
                    borderColor: 'var(--token-semantic-colors-border-subtle)',
                    backgroundColor: 'var(--token-semantic-colors-surface-background)',
                  }}
                >
                  <AvatarGroup urls={avatars} max={4} size="sm" />
                </div>
              ) : (
                <div
                  className="grid h-11 w-11 shrink-0 place-items-center rounded-full border"
                  style={{
                    borderColor: 'var(--token-semantic-colors-border-subtle)',
                    backgroundColor: 'var(--token-semantic-colors-surface-background)',
                    color: 'var(--token-semantic-colors-interaction-primary-default)',
                  }}
                  aria-label={`${members.length} trip members`}
                >
                  <AppIcon name="users" size={18} />
                </div>
              )}
            </div>
            <div
              className="mt-4 grid grid-cols-2 gap-2 border-t pt-3"
              style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
            >
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-xl"
                  style={{
                    backgroundColor:
                      'var(--token-semantic-colors-interaction-primary-soft)',
                    color:
                      'var(--token-semantic-colors-interaction-primary-default)',
                  }}
                >
                  <AppIcon name="map-pin" size={16} />
                </span>
                <div className="min-w-0">
                  <Typography variant="overline" color="textTertiary">
                    Destinations
                  </Typography>
                  <Typography variant="caption" weight="bold" color="textPrimary" truncate>
                    {formatTripHeaderDestinations(stops, trip.destination, trip.title)}
                  </Typography>
                </div>
              </div>
              <div className="flex min-w-0 items-center justify-end gap-2">
                <span
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-xl"
                  style={{
                    backgroundColor:
                      'var(--token-semantic-colors-surface-sunken)',
                    color: 'var(--token-semantic-colors-text-secondary)',
                  }}
                >
                  <AppIcon name="users" size={16} />
                </span>
                <div className="min-w-0">
                  <Typography variant="overline" color="textTertiary">
                    Travelers
                  </Typography>
                  <Typography variant="caption" weight="bold" color="textPrimary">
                    {members.length}
                  </Typography>
                </div>
              </div>
            </div>
          </section>
        </div>
      </GlassCard>

        </>
      ) : null}

      {/* Single navigation rail; only Overview exposes the quick-action group.
          Related tools remain available from More on every section. */}
      <div ref={workspaceRef} className="flex min-w-0 flex-wrap items-center justify-between gap-2 scroll-mt-4">
        <ScrollableTabs
          tabs={TABS}
          activeKey={activeTab}
          onChange={focusTab}
          size="sm"
          ariaLabel="Trip workspace sections"
        />
        {activeTab === 'Overview' ? (
          <div role="group" aria-label="Trip actions" className="flex min-w-0 flex-wrap items-center gap-2">
            {canEdit ? (
              <Button variant="primary" size="sm" className="shrink-0" onClick={() => router.push(`/trips/${tripId}/expenses/add`)} leftIcon={<AppIcon name="plus" size={16} />}>
                Add Expense
              </Button>
            ) : null}
            <Button variant="glass" size="sm" className="shrink-0" onClick={() => router.push(`/settlements/${tripId}`)} leftIcon={<AppIcon name="check-circle" size={16} />}>
              Settle Up{settlementStatus === 'ready' ? ` (${pendingSettlementsCount})` : ''}
            </Button>
            <Button variant="glass" size="sm" className="shrink-0" onClick={openReport} leftIcon={<AppIcon name="file-text" size={16} />}>
              PDF Report
            </Button>
            <Button variant="glass" size="sm" className="shrink-0" onClick={() => setMoreToolsOpen(true)} leftIcon={<AppIcon name="more-horizontal" size={16} />}>
              More
            </Button>
          </div>
        ) : null}
      </div>

      {/* Planner owns a compact, draft-aware header. Every other workspace
          section gets a compact identity header rather than the Overview cover. */}
      {activeTab !== 'Overview' && activeTab !== 'Planner' ? (
        <Card variant="solid" padding="sm" pattern="card" patternDensity="subtle" patternPlacement="corner-tr" data-testid="trip-compact-header">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <nav aria-label="Trip breadcrumb" className="flex items-center gap-1.5 text-xs text-secondary">
                <button type="button" onClick={() => router.push('/trips')} className="font-semibold hover:underline focus-visible:outline-2">Trips</button>
                <span aria-hidden="true">/</span>
                <span className="font-semibold">{activeTab}</span>
              </nav>
              <h1 className="text-lg sm:text-xl font-extrabold tracking-tight leading-snug break-words" style={{ color: 'var(--token-semantic-colors-text-primary)' }}>{trip.title}</h1>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                <span className="inline-flex items-center gap-1"><AppIcon name="calendar" size={13} />{formatDateRange(trip.startDate, trip.endDate)}</span>
                <span aria-hidden="true">·</span><span>{members.length} {members.length === 1 ? 'traveller' : 'travellers'}</span>
              </div>
            </div>
            <Button type="button" variant="outline" size="sm" className="shrink-0" onClick={() => setMoreToolsOpen(true)} leftIcon={<AppIcon name="more-horizontal" size={15} />}>More</Button>
          </div>
        </Card>
      ) : null}

      {activeTab === 'Chat' && user && <TripChat key={tripId + ':' + (user._id || user.firebaseUid)} tripId={tripId} />}

      {activeTab === 'Overview' ? (
        <div className="space-y-5">
          <TripOverviewDashboard
            tripId={tripId}
            key={tripId}
            trip={trip}
            plannedBudget={
              travelPlan?.budgetOverview?.total ??
              travelPlanOverview?.budgetOverview?.total ??
              trip?.planningSummary?.plannedBudget
            }
            planningProgressOverall={
              verifiedPackingReadiness(travelPlan) ??
              verifiedPackingReadiness(travelPlanOverview)
            }
            pendingSettlementsCount={pendingSettlementsCount}
            pendingSettlementAmount={pendingSettlementAmount}
            settlementStatus={settlementStatus}
            expenses={expenses}
            expensesLoading={expensesLoading}
            expensesFetching={expensesFetching}
            expensesComplete={!expensesLoading && !expensesError && !expensesPlaceholder && hasCompleteOverviewExpensePages(expensesData?.pages,tripId)}
            expensesError={expensesError}
            onRetryExpenses={() => void refetchExpenses()}
            onLoadMoreExpenses={hasMoreExpenses ? () => void fetchMoreExpenses() : undefined}
            members={members}
            onExpenseClick={(expense) =>
              router.push(`/expenses/${expense._id || expense.id}`)
            }
            onAddExpense={() => router.push(`/trips/${tripId}/expenses/add`)}
            onViewAllExpenses={() => router.push(`/trips/${tripId}/expenses`)}
            onOpenStops={() => focusTab('Stops')}
            onOpenSettlement={() => router.push(`/settlements/${tripId}`)}
            onOpenPlanner={() => focusTab('Planner')}
          />

          <GlassCard
            variant="subtle"
            padding="lg"
            className="space-y-4 border"
            style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <Typography variant="subtitle" weight="bold" color="textPrimary">
                  Your route
                </Typography>
                <Typography variant="caption" color="textSecondary">
                  {(() => {
                    const realDestinations = getRealDestinationStops(stops, trip.title);
                    return `${realDestinations.length} destination${realDestinations.length === 1 ? '' : 's'} · ${members.length} crew member${members.length === 1 ? '' : 's'}`;
                  })()}
                </Typography>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => router.push(`/trips/${tripId}/stops/add`)}
                leftIcon={<AppIcon name="plus" size={15} />}
              >
                Add stop
              </Button>
            </div>
            {stops.length === 0 ? (
              <EmptyState
                icon="map-pin"
                title="No destinations yet"
                description="Add a stop to start mapping your route and local budgets."
                actionLabel="Add first stop"
                onAction={() => router.push(`/trips/${tripId}/stops/add`)}
              />
            ) : (
              <div className="flex gap-3 overflow-x-auto pb-1">
                {stops.map((stop, index) => {
                  const placeholder = isPlaceholderStop(stop, trip.title);
                  const stopLabel = getStopDisplayLabel(stop, trip.title);
                  return (
                    <button
                      key={stop._id || stop.id || index}
                      type="button"
                      onClick={() =>
                        router.push(
                          `/trips/${tripId}/stops/${stop._id || stop.id}`,
                        )
                      }
                      className="flex min-w-[210px] flex-1 items-center gap-3 rounded-2xl border p-3 text-left transition-transform hover:-translate-y-0.5 backdrop-blur-sm"
                      style={{
                        borderColor: 'var(--token-semantic-colors-border-subtle)',
                        backgroundColor:
                          'color-mix(in oklab, var(--token-semantic-colors-surface-background) 56%, transparent)',
                      }}
                    >
                      <span
                        className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-lg"
                        style={{
                          backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                        }}
                      >
                        {stop.emoji || '📍'}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span
                          className="block truncate text-sm font-bold"
                          style={{
                            color: placeholder
                              ? 'var(--token-semantic-colors-text-secondary)'
                              : 'var(--token-semantic-colors-text-primary)',
                          }}
                        >
                          {placeholder ? stopLabel : `${index + 1}. ${stopLabel}`}
                        </span>
                        <span
                          className="block truncate text-xs"
                          style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                        >
                          {placeholder
                            ? `Tap to add destination · ${stop.currency || baseCurrency}`
                            : resolveCountryName(stop.country, stop.countryCode) ||
                              stop.currency ||
                              baseCurrency}
                        </span>
                      </span>
                      <span
                        className="shrink-0 text-xs font-bold"
                        style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                      >
                        {formatCurrency(stop.totalSpentBase ?? 0, baseCurrency)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </GlassCard>
        </div>
      ) : null}

      {activeTab === 'Planner' ? (
        <div className="space-y-5">
          {travelPlanLoading && !travelPlan ? (
            <div className="space-y-4">
              <Skeleton height={160} />
              <Skeleton height={220} />
            </div>
          ) : travelPlanError && !retainPlannerDraft ? (
            <RetryErrorState
              title="Could not load travel plan"
              message={
                travelPlanErrObj instanceof Error
                  ? travelPlanErrObj.message
                  : 'Unable to fetch planner details.'
              }
              onRetry={() => void refetchTravelPlan()}
            />
          ) : travelPlan && !planPlaceholder ? (
            <>
            {retainPlannerDraft ? (
              <div role="status" className="flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm">
                Latest itinerary refresh failed. The last loaded plan and your open draft are retained.
                <Button variant="outline" size="sm" onClick={() => void refetchTravelPlan()}>Retry itinerary refresh</Button>
              </div>
            ) : null}
            <TravelPlanWorkspace
              tripId={tripId}
              tripTitle={trip.title}
              tripStatus={trip.status}
              tripStartDate={trip.startDate}
              tripEndDate={trip.endDate}
              plannedGroupSize={trip.plannedGroupSize}
              baseCurrency={baseCurrency}
              stops={stops}
              members={members}
              plan={travelPlan}
              canEdit={canEdit}
              onOpenMoreTools={() => setMoreToolsOpen(true)}
              onRefreshPlan={() => void refetchTravelPlan()}
            />
            </>
          ) : (
            <EmptyState
              icon="map"
              title="Planner not initialized"
              description="Refresh to initialize the shared travel plan for this trip."
              actionLabel="Reload plan"
              onAction={() => void refetchTravelPlan()}
            />
          )}
        </div>
      ) : null}

      {activeTab === 'Expenses' ? (
        <div className="space-y-3">
          <Card variant="solid" padding="sm" className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <Typography variant="subtitle" weight="bold" color="textPrimary">Trip expenses</Typography>
              <Typography variant="caption" color="textSecondary">
                {expensesLoading || expensesPlaceholder ? 'Checking expense records…' : expensesError ? 'Expense records unavailable' : `${expenses.length} loaded ${expenses.length === 1 ? 'expense' : 'expenses'}`}
              </Typography>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => router.push(`/trips/${tripId}/expenses`)} leftIcon={<AppIcon name="list" size={14} />}>
                Full Ledger View
              </Button>
              <Button variant="primary" size="sm" onClick={() => router.push(`/trips/${tripId}/expenses/add`)} leftIcon={<AppIcon name="plus" size={16} />}>
                Add Expense
              </Button>
            </div>
          </Card>

          <SpendReconciliationPanel compact state={reconciliation.state} stops={stops} onRetry={() => void reconciliation.refetch()}
            toolbar={<GroupFinancialTimelinePanel tripId={tripId} compact />} />

          {expensesLoading && expenses.length === 0 ? (
            <div className="space-y-3">
              <Skeleton height={80} />
              <Skeleton height={80} />
            </div>
          ) : expensesError ? (
            <RetryErrorState
              title="Could not load expenses"
              message={
                expensesErrObj instanceof Error
                  ? expensesErrObj.message
                  : 'Failed to load trip expenses.'
              }
              onRetry={() => void refetchExpenses()}
            />
          ) : expenses.length === 0 ? (
            <EmptyState
              icon="receipt"
              title="No expenses yet"
              description="Add shared trip bills to split cleanly among your crew."
              actionLabel="Add First Expense"
              onAction={() => router.push(`/trips/${tripId}/expenses/add`)}
            />
          ) : (
            <TripExpenseTimeline
              expenses={expenses}
              members={members}
              tripStartDate={trip.startDate}
              tripEndDate={trip.endDate}
              hasNextPage={Boolean(hasMoreExpenses)}
              isFetchingNextPage={isFetchingMoreExpenses}
              onExpenseClick={(expense) =>
                router.push(`/expenses/${expense._id || expense.id}`)
              }
              onLoadMore={() => void fetchMoreExpenses()}
            />
          )}
        </div>
      ) : null}

      {activeTab === 'Stops' ? (
        <TripStopsSection
          stops={stops}
          tripId={tripId}
          tripTitle={trip.title}
          baseCurrency={baseCurrency}
          onAddStop={() => router.push(`/trips/${tripId}/stops/add`)}
          onReorderStops={() => router.push(`/trips/${tripId}/stops/reorder`)}
          onOpenRouteMap={() => router.push(`/trips/${tripId}/map`)}
        />
      ) : null}

      {activeTab === 'Members' ? (
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <Typography variant="subtitle" weight="bold" color="textPrimary">
                  Your crew · {members.length}
                </Typography>
                <Typography variant="caption" color="textSecondary">
                  See who is on the trip and how shared costs are tracking.
                </Typography>
              </div>
              {isAdmin ? (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => setAddMemberModal(true)}
                  leftIcon={<AppIcon name="user-plus" size={16} />}
                >
                  Add Member
                </Button>
              ) : null}
            </div>

            {membersLoading && members.length === 0 ? (
              <div className="space-y-2.5">
                <Skeleton height={68} />
                <Skeleton height={68} />
              </div>
            ) : membersError && members.length === 0 ? (
              <RetryErrorState
                title="Could not load members"
                message={
                  membersErrObj instanceof Error
                    ? membersErrObj.message
                    : 'Unable to fetch member balances.'
                }
                onRetry={() => void refetchMembers()}
              />
            ) : members.length === 0 ? (
              <EmptyState
                icon="users"
                title="No members found"
                description="Share an invite link or invite friends to collaborate on this trip."
              />
            ) : (
            <div className="max-h-[520px] space-y-2.5 overflow-y-auto pr-1">
              {members.map((m) => (
                <Card
                  key={m.userId || m.id}
                  variant="outlined"
                  padding="md"
                  className="flex flex-col gap-3 transition-shadow hover:shadow-md sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar
                      url={m.photoURL || m.avatar || m.avatarUrl}
                      fallback={(m.displayName || m.name || '?').charAt(0)}
                      size="md"
                    />
                    <div className="min-w-0">
                      <Typography variant="bodySm" weight="bold" color="textPrimary" truncate>
                        {m.displayName || m.name || 'Member'}
                      </Typography>
                      <Typography variant="caption" color="textSecondary" truncate>
                        {m.email || 'Trip member'}
                      </Typography>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-4 sm:justify-end">
                    <div className="min-w-[4.5rem] text-right">
                      <Typography variant="caption" color="textTertiary">
                        PAID
                      </Typography>
                      <Typography variant="caption" weight="semibold" color="textPrimary">
                        {typeof m.totalPaidBase === 'number'
                          ? formatCurrency(m.totalPaidBase, baseCurrency)
                          : '—'}
                      </Typography>
                    </div>
                    <div className="min-w-[4.5rem] text-right">
                      <Typography variant="caption" color="textTertiary">
                        SHARE
                      </Typography>
                      <Typography variant="caption" weight="semibold" color="textPrimary">
                        {typeof m.totalOwesBase === 'number'
                          ? formatCurrency(m.totalOwesBase, baseCurrency)
                          : '—'}
                      </Typography>
                    </div>
                    {(() => {
                      const effRole = resolveMemberEffectiveRole(trip, m);
                      return (
                        <Badge
                          variant={
                            effRole === 'owner'
                              ? 'warning'
                              : effRole === 'admin'
                                ? 'info'
                                : 'neutral'
                          }
                          label={effRole.charAt(0).toUpperCase() + effRole.slice(1)}
                        />
                      );
                    })()}
                  </div>
                </Card>
              ))}
            </div>
            )}

            {isAdmin && joinRequestsError ? (
              <RetryErrorState title="Could not load join requests" message="Pending requests are unavailable." onRetry={()=>void refetchJoinRequests()} />
            ) : isAdmin && joinRequests.length > 0 ? (
              <GlassCard padding="lg" className="space-y-3">
                <Typography variant="subtitle" weight="bold" color="textPrimary">
                  Pending Join Requests ({joinRequests.length})
                </Typography>
                {joinRequests.map((req) => (
                  <Card key={req._id} variant="outlined" padding="sm" className="flex items-center justify-between gap-2">
                    <Typography variant="bodySm" weight="semibold" color="textPrimary">
                      {joinRequesterName(req)}
                    </Typography>
                    <div className="flex gap-2">
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={approveJoinMutation.isPending || rejectJoinMutation.isPending}
                        onClick={() => {const review=captureInvitationReview(req);if(review)approveJoinMutation.mutate(review);}}
                      >
                        Approve
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={approveJoinMutation.isPending || rejectJoinMutation.isPending}
                        onClick={() => {const review=captureInvitationReview(req);if(review)rejectJoinMutation.mutate(review);}}
                      >
                        Decline
                      </Button>
                    </div>
                  </Card>
                ))}
              </GlassCard>
            ) : null}
          </div>

          <GlassCard padding="lg" className="space-y-4 lg:col-span-5">
            <div className="flex items-start gap-3">
              <span
                className="grid h-10 w-10 shrink-0 place-items-center rounded-xl"
                style={{
                  backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
                  color: 'var(--token-semantic-colors-interaction-primary-default)',
                }}
              >
                <AppIcon name="user-plus" size={18} />
              </span>
              <div>
                <Typography variant="subtitle" weight="bold" color="textPrimary">
                  Invite your crew
                </Typography>
                <Typography variant="caption" color="textSecondary">
                  Share a code or link to bring people into this trip.
                </Typography>
              </div>
            </div>
            {inviteCodeStr ? (
              <>
                <div
                  className="rounded-xl border p-4 text-center font-mono text-2xl font-extrabold tracking-widest"
                  style={{
                    backgroundColor: 'var(--token-semantic-colors-surface-elevated)',
                    borderColor: 'var(--token-semantic-colors-border-default)',
                    color: 'var(--token-semantic-colors-interaction-primary-default)',
                  }}
                >
                  {inviteCodeStr}
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full"
                    onClick={() => void handleCopyInvite()}
                    leftIcon={<AppIcon name="copy" size={14} />}
                  >
                    Copy Code
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    className="w-full"
                    onClick={() => void handleShareInvite()}
                    leftIcon={<AppIcon name="share-2" size={14} />}
                  >
                    Share Link
                  </Button>
                </div>
                {isAdmin ? (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full"
                      loading={generateInviteMutation.isPending}
                      onClick={() => void generateInviteMutation.mutateAsync({ tripId })}
                    >
                      Regenerate Code
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      className="w-full"
                      loading={revokeInviteMutation.isPending}
                      onClick={() =>
                        showConfirmDialog({
                          title: 'Revoke Invite Code?',
                          message: 'Existing members stay in the trip, but this code will stop working immediately.',
                          confirmLabel: 'Revoke Code',
                          destructive: true,
                          onConfirm: () => {
                            void revokeInviteMutation.mutateAsync(tripId);
                          },
                        })
                      }
                    >
                      Revoke Invite
                    </Button>
                  </div>
                ) : null}
              </>
            ) : (
              <Button
                variant="primary"
                size="md"
                fullWidth
                loading={generateInviteMutation.isPending}
                onClick={() => void generateInviteMutation.mutateAsync({ tripId })}
              >
                Generate Invite Code
              </Button>
            )}
          </GlassCard>
        </div>
      ) : null}

      {activeTab === 'Settle' ? (
        <GlassCard padding="lg" className="space-y-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex min-w-0 items-start gap-3">
              <span
                className="grid h-10 w-10 shrink-0 place-items-center rounded-xl"
                style={{
                  backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
                  color: 'var(--token-semantic-colors-interaction-primary-default)',
                }}
              >
                <AppIcon name="arrow-left-right" size={18} />
              </span>
              <div className="min-w-0">
                <Typography variant="subtitle" weight="bold" color="textPrimary">
                  Settle up
                </Typography>
                <Typography variant="caption" color="textSecondary">
                  {settlementStatus === 'ready'
                    ? `${pendingSettlementsCount} transfer${pendingSettlementsCount === 1 ? '' : 's'} left to settle this trip.`
                    : settlementStatus === 'loading' ? 'Updating settlement balances…' : settlementStatus === 'stale' ? 'Balances need recalculation' : 'Settlement balances unavailable'}
                </Typography>
                {settlementData?.settlement?.isStale ? (
                  <div className="mt-2">
                    <Badge variant="warning" label="Balances need recalculation" />
                  </div>
                ) : null}
              </div>
            </div>

            <div className="rounded-2xl border px-4 py-3 sm:min-w-48 sm:text-right"
              style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
            >
              <Typography variant="caption" color="textSecondary">
                TOTAL TO SETTLE
              </Typography>
              <Typography variant="h3" weight="bold" color="primary">
                {settlementStatus === 'ready' ? formatCurrency(pendingSettlementAmount, baseCurrency) : '—'}
              </Typography>
            </div>
          </div>

          <div className="flex flex-col gap-2 border-t pt-4 sm:flex-row sm:justify-end"
            style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
          >
            <Button
              variant="outline"
              size="sm"
              className="w-full sm:w-auto"
              loading={calcSettlementMutation.isPending}
              onClick={() => void calcSettlementMutation.mutateAsync(tripId)}
            >
              Recalculate
            </Button>
            <Button
              variant="primary"
              size="sm"
              className="w-full sm:w-auto"
              onClick={() => router.push(`/settlements/${tripId}`)}
              leftIcon={<AppIcon name="arrow-up-right" size={15} />}
            >
              Open Settlement Hub
            </Button>
          </div>

          {settlementStatus === 'loading' && (!settlementReady || settlementTransactions.length === 0) ? (
            <Skeleton height={160} />
          ) : settlementUnavailable ? (
            <RetryErrorState
              title="Could not load settlements"
              message={
                settlementErrObj instanceof Error
                  ? settlementErrObj.message
                  : 'Unable to fetch settlement plan.'
              }
              onRetry={() => void refetchSettlement()}
            />
          ) : settlementStatus === 'stale' && settlementTransactions.length === 0 ? (
            <RetryErrorState
              title="Balances need recalculation"
              message="This trip has an out-of-date balance snapshot."
              onRetry={() => void calcSettlementMutation.mutateAsync(tripId)}
            />
          ) : settlementTransactions.length === 0 ? (
            <EmptyState
              icon="check-circle"
              title="All balances settled"
              description="No pending transfers exist for this trip right now."
            />
          ) : (
            <div className="space-y-3">
              {settlementTransactions.map((tx) => {
                const normalizedStatus = String(tx.status || 'pending').toLowerCase();
                const payerName = tx.fromName || tx.fromUserName || getParticipantName(tx.from);
                const recipientName =
                  tx.toName || tx.toUserName || getParticipantName(tx.to);
                return (
                  <Card
                    key={tx._id || tx.id}
                    variant="outlined"
                    padding="md"
                    className="flex flex-col gap-4 transition-shadow hover:shadow-md sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar fallback={getInitials(payerName)} size="sm" />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Typography variant="bodySm" weight="semibold" color="textPrimary">
                            {payerName}
                          </Typography>
                          <AppIcon
                            name="arrow-right"
                            size={14}
                            color="var(--token-semantic-colors-text-tertiary)"
                          />
                          <Typography variant="bodySm" weight="semibold" color="textPrimary">
                            {recipientName}
                          </Typography>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2">
                          <Badge
                            variant={settlementStatusVariant(normalizedStatus)}
                            label={
                              normalizedStatus.charAt(0).toUpperCase() +
                              normalizedStatus.slice(1)
                            }
                          />
                          <Typography variant="caption" color="textSecondary">
                            Settlement transfer
                          </Typography>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-3 border-t pt-3 sm:block sm:border-t-0 sm:pt-0 sm:text-right">
                      <Typography variant="caption" color="textSecondary" className="sm:hidden">
                        Amount
                      </Typography>
                      <Typography variant="h3" weight="bold" color="primary" className="tabular-nums">
                        {formatCurrency(
                          tx.amountBase ?? tx.amount ?? 0,
                          tx.baseCurrency || baseCurrency,
                        )}
                      </Typography>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </GlassCard>
      ) : null}

      {activeTab === 'Explore' ? (
        <GlassCard padding="lg" className="space-y-4">
          {(() => {
            const firstRealStop = getRealDestinationStops(stops, trip.title)[0];
            const realDestination =
              trip.destination?.trim() ||
              (firstRealStop ? getStopDisplayLabel(firstRealStop, trip.title) : '') ||
              '';
            return (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <Typography variant="subtitle" weight="bold" color="textPrimary">
                    Local Stays, Cafes &amp; Verified Experiences
                  </Typography>
                  <Typography variant="caption" color="textSecondary">
                    {realDestination
                      ? `Browse vetted Wakeru local partners near ${realDestination}.`
                      : 'Add a destination to your trip to discover verified local partners.'}
                  </Typography>
                </div>
                {realDestination ? (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() =>
                      router.push(`/discover?q=${encodeURIComponent(realDestination)}`)
                    }
                  >
                    Browse Local Directory
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => router.push(`/trips/${tripId}/stops/add`)}
                    leftIcon={<AppIcon name="map-pin" size={14} />}
                  >
                    Add a destination
                  </Button>
                )}
              </div>
            );
          })()}
        </GlassCard>
      ) : null}

      {/* Invite & Add Member Modal */}
      <Modal
        isOpen={addMemberModal}
        onClose={() => setAddMemberModal(false)}
        title="Invite & Add Members"
        size="md"
      >
        <div className="space-y-4">
          {inviteCodeStr ? (
            <div
              className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border p-3"
              style={{
                backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                borderColor: 'var(--token-semantic-colors-border-subtle)',
              }}
            >
              <div className="min-w-0">
                <Typography variant="overline" color="textTertiary">
                  Invite Code
                </Typography>
                <Typography variant="subtitle" weight="bold" color="textPrimary">
                  {inviteCodeStr}
                </Typography>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handleCopyInvite()}
                  leftIcon={<AppIcon name="copy" size={14} />}
                >
                  Copy
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={() => void handleShareInvite()}
                  leftIcon={<AppIcon name="share-2" size={14} />}
                >
                  Share Link
                </Button>
              </div>
            </div>
          ) : isAdmin ? (
            <div className="flex items-center justify-between gap-2 rounded-2xl border p-3" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
              <Typography variant="caption" color="textSecondary">
                Generate a link so friends can join this trip.
              </Typography>
              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={generateInviteMutation.isPending}
                onClick={() => void generateInviteMutation.mutateAsync({ tripId })}
              >
                Create Invite Link
              </Button>
            </div>
          ) : null}

          <Input
            label="Search users by name or email"
            placeholder="Start typing..."
            value={memberQuery}
            onChangeText={setMemberQuery}
          />
          <div className="space-y-2 max-h-64 overflow-y-auto" aria-live="polite">
            {(() => {
              const trimmedQuery = memberQuery.trim();
              if (trimmedQuery.length === 0) {
                return (
                  <p
                    role="status"
                    className="rounded-xl border border-dashed px-3 py-4 text-center text-xs"
                    style={{
                      borderColor: 'var(--token-semantic-colors-border-subtle)',
                      color: 'var(--token-semantic-colors-text-secondary)',
                    }}
                  >
                    Type at least 2 characters to search Wakeru accounts by name or email.
                  </p>
                );
              }
              if (trimmedQuery.length < 2) {
                return (
                  <p
                    role="status"
                    className="rounded-xl border border-dashed px-3 py-4 text-center text-xs"
                    style={{
                      borderColor: 'var(--token-semantic-colors-border-subtle)',
                      color: 'var(--token-semantic-colors-text-secondary)',
                    }}
                  >
                    Enter at least 2 characters to search.
                  </p>
                );
              }
              if (searchLoading || searchFetching || debouncedQuery.trim() !== trimmedQuery) {
                return (
                  <p
                    role="status"
                    className="rounded-xl border border-dashed px-3 py-4 text-center text-xs"
                    style={{
                      borderColor: 'var(--token-semantic-colors-border-subtle)',
                      color: 'var(--token-semantic-colors-text-secondary)',
                    }}
                  >
                    Searching users…
                  </p>
                );
              }
              if (searchError) {
                return (
                  <div
                    role="alert"
                    className="space-y-2 rounded-xl border px-3 py-4 text-center text-xs"
                    style={{
                      borderColor: 'var(--token-semantic-colors-feedback-error-border)',
                      backgroundColor: 'var(--token-semantic-colors-feedback-error-background)',
                      color: 'var(--token-semantic-colors-feedback-error-text)',
                    }}
                  >
                    <p>
                      {searchErrObj instanceof Error
                        ? searchErrObj.message
                        : 'Could not search users right now.'}
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void refetchSearchUsers()}
                    >
                      Retry search
                    </Button>
                  </div>
                );
              }
              if (searchedUsers.length === 0) {
                return (
                  <p
                    role="status"
                    className="rounded-xl border border-dashed px-3 py-4 text-center text-xs"
                    style={{
                      borderColor: 'var(--token-semantic-colors-border-subtle)',
                      color: 'var(--token-semantic-colors-text-secondary)',
                    }}
                  >
                    No matching users found for &ldquo;{trimmedQuery}&rdquo;. You can share the invite link instead.
                  </p>
                );
              }
              return <>
                <p role="status" className="text-xs">{searchedUsers.length} matching {searchedUsers.length===1?'user':'users'} found.</p>
                {searchedUsers.map((u) => {
                const uid = u._id || u.id || '';
                const alreadyAdded = members.some((m) => m.userId === uid);
                return (
                  <Card
                    key={uid}
                    variant="outlined"
                    padding="sm"
                    className="flex items-center justify-between gap-2"
                  >
                    <div>
                      <Typography variant="bodySm" weight="semibold" color="textPrimary">
                        {u.displayName || u.name}
                      </Typography>
                      <Typography variant="caption" color="textSecondary">
                        {u.email || ''}
                      </Typography>
                    </div>
                    <Button
                      variant={alreadyAdded ? 'outline' : 'primary'}
                      size="sm"
                      disabled={!uid || alreadyAdded || addMemberMutation.isPending}
                      onClick={() =>
                        uid &&
                        void addMemberMutation
                          .mutateAsync({ tripId, userId: uid })
                          .then(() => setAddMemberModal(false))
                          .catch(() => undefined)
                      }
                    >
                      {alreadyAdded ? 'Joined' : 'Add'}
                    </Button>
                  </Card>
                );
              })}
              </>;
            })()}
          </div>
        </div>
      </Modal>

      {/* Trip Actions & Tools Modal (Native Parity) */}
      <Modal
        isOpen={moreToolsOpen}
        onClose={() => setMoreToolsOpen(false)}
        title="Trip Actions & Tools"
        size="md"
      >
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-3">
          {[
            ...(canEdit ? [{
              label: 'Add Expense',
              disabled: false, hint: undefined,
              icon: 'plus' as const,
              bg: 'var(--token-semantic-colors-interaction-primary-soft)',
              color: 'var(--token-semantic-colors-interaction-primary-default)',
              onClick: () => { setMoreToolsOpen(false); router.push(`/trips/${tripId}/expenses/add`); },
            }] : []),
            ...(isAdmin ? [{
              label: 'Invite',
              disabled: false, hint: undefined,
              icon: 'user-plus' as const,
              bg: 'var(--token-semantic-colors-interaction-primary-soft)',
              color: 'var(--token-semantic-colors-interaction-primary-default)',
              onClick: () => { setMoreToolsOpen(false); setAddMemberModal(true); },
            }] : []),
            {
              label: 'Budget',
              icon: 'pie-chart' as const,
              bg: 'var(--token-semantic-colors-surface-sunken)',
              color: 'var(--token-semantic-colors-text-primary)',
              onClick: () => {
                setMoreToolsOpen(false);
                if (isAdmin) router.push(`/trips/${tripId}/settings#budget`);
                else setActiveTab('Planner');
              },
            },
            {
              label: 'Settle Up',
              icon: 'credit-card' as const,
              bg: 'rgba(8, 127, 112, 0.12)',
              color: '#087f70',
              onClick: () => {
                setMoreToolsOpen(false);
                router.push(`/settlements/${tripId}`);
              },
            },
            {
              label: 'Analytics',
              icon: 'bar-chart-2' as const,
              bg: 'rgba(59, 130, 246, 0.12)',
              color: '#2563eb',
              onClick: () => {
                setMoreToolsOpen(false);
                router.push(`/trips/${tripId}/analytics`);
              },
            },
            {
              label: 'Rankings',
              icon: 'award' as const,
              bg: 'rgba(245, 158, 11, 0.14)',
              color: '#d97706',
              onClick: () => {
                setMoreToolsOpen(false);
                router.push(`/trips/${tripId}/leaderboard`);
              },
            },
            {
              label: 'Trip Story',
              icon: 'film' as const,
              bg: 'rgba(168, 85, 247, 0.12)',
              color: '#9333ea',
              onClick: () => {
                setMoreToolsOpen(false);
                router.push(`/trips/${tripId}/story`);
              },
            },
            {
              label: 'Map View',
              icon: 'map-pin' as const,
              bg: 'rgba(16, 185, 129, 0.12)',
              color: '#059669',
              onClick: () => {
                setMoreToolsOpen(false);
                router.push(`/trips/${tripId}/map`);
              },
            },
            {
              label: 'Share Plan (Blueprint)',
              icon: 'share-2' as const,
              bg: 'var(--token-semantic-colors-interaction-primary-soft)',
              color: 'var(--token-semantic-colors-interaction-primary-default)',
              onClick: () => {
                setMoreToolsOpen(false);
                setPublishBlueprintOpen(true);
              },
            },
            {
              label: 'PDF Report',
              icon: 'file-text' as const,
              bg: 'rgba(6, 182, 212, 0.12)',
              color: '#0891b2',
              onClick: () => {
                setMoreToolsOpen(false);
                openReport();
              },
            },
            {
              label: trip.isArchived ? 'Restore' : 'Archive',
              icon: (trip.isArchived ? 'refresh-cw' : 'package') as 'refresh-cw' | 'package',
              bg: 'rgba(239, 68, 68, 0.12)',
              color: isOwner
                ? '#dc2626'
                : 'var(--token-semantic-colors-text-tertiary)',
              hint: !isOwner ? 'Owner only' : undefined,
              disabled: !isOwner,
              onClick: () => {
                if (!isOwner) return;
                setMoreToolsOpen(false);
                handleArchiveToggle();
              },
            },
            {
              label: 'Settings',
              icon: 'settings' as const,
              bg: 'var(--token-semantic-colors-surface-sunken)',
              color: isAdmin
                ? 'var(--token-semantic-colors-text-primary)'
                : 'var(--token-semantic-colors-text-tertiary)',
              hint: !isAdmin ? 'Admin only' : undefined,
              disabled: !isAdmin,
              onClick: () => {
                if (!isAdmin) return;
                setMoreToolsOpen(false);
                router.push(`/trips/${tripId}/settings`);
              },
            },
          ].map((tool) => (
            <button
              key={tool.label}
              type="button"
              disabled={tool.disabled}
              onClick={tool.onClick}
              className={`flex flex-col items-center justify-start gap-2 rounded-2xl border p-3 text-center transition-all ${
                tool.disabled
                  ? 'opacity-60 cursor-not-allowed'
                  : 'hover:-translate-y-0.5 cursor-pointer'
              }`}
              style={{
                borderColor: 'var(--token-semantic-colors-border-subtle)',
                backgroundColor: 'var(--token-semantic-colors-surface-raised)',
              }}
            >
              <span
                className="grid h-11 w-11 place-items-center rounded-2xl"
                style={{ backgroundColor: tool.bg, color: tool.color }}
              >
                <AppIcon name={tool.icon} size={20} />
              </span>
              <span
                className="text-xs font-semibold leading-tight"
                style={{ color: 'var(--token-semantic-colors-text-primary)' }}
              >
                {tool.label}
              </span>
              {tool.hint ? (
                <span
                  className="text-[10px]"
                  style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                >
                  {tool.hint}
                </span>
              ) : null}
            </button>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap justify-between gap-2 border-t pt-3" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setMoreToolsOpen(false);
              router.push(`/trips/${tripId}/insights`);
            }}
            leftIcon={<AppIcon name="sparkles" size={14} />}
          >
            Insights
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setMoreToolsOpen(false);
              router.push(`/trips/${tripId}/summary`);
            }}
            leftIcon={<AppIcon name="file-text" size={14} />}
          >
            Full Summary
          </Button>
        </div>
      </Modal>

      {/* PDF & Text Trip Report Modal */}
      <Modal
        isOpen={reportModalOpen}
        onClose={() => setReportModalOpen(false)}
        title={trip.status === 'completed' ? "Trip Completion Report & PDF Export" : "Trip Report & PDF Export"}
        description="Save a formatted PDF report via your browser print dialog or share a clean text summary."
        size="sm"
      >
        <div className="space-y-2.5">
          <Button
            type="button"
            variant="primary"
            fullWidth
            disabled={!reportCanShare}
            onClick={handlePrintPdfReport}
            leftIcon={<AppIcon name="file-text" size={16} />}
          >
            Print / Save PDF Report
          </Button>
          <Button
            type="button"
            variant="outline"
            fullWidth
            disabled={!reportCanShare}
            onClick={handleDownloadReport}
            leftIcon={<AppIcon name="download" size={16} />}
          >
            Download Printable Report
          </Button>
          <Button
            type="button"
            variant="outline"
            fullWidth
            disabled={!reportCanShare}
            onClick={() => void handleShareTextReport()}
            leftIcon={<AppIcon name="share-2" size={16} />}
          >
            Share Text Summary
          </Button>
          <Button
            type="button"
            variant="ghost"
            fullWidth
            disabled={!reportCanShare}
            onClick={() => void handleCopyTextReport()}
            leftIcon={<AppIcon name="copy" size={16} />}
          >
            Copy Text Report
          </Button>
          {settlementLoading && !settlementData ? (
            <p
              className="text-xs"
              style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
              role="status"
            >
              Syncing Settle Up balances…
            </p>
          ) : settlementError && !settlementData ? (
            <p
              className="text-xs"
              style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
              role="status"
            >
              Settle Up unavailable; outstanding balances will not be guessed.
            </p>
          ) : null}
          {reconciliation.state.status !== 'ready' ? (
            <div className="space-y-1">
              <p role="status" className="text-xs">{reconciliation.state.status === 'loading' ? 'Loading shared spend reconciliation…' : 'Shared spend reconciliation unavailable; report does not claim a net.'}</p>
              {reconciliation.state.status === 'unavailable' ? <Button type="button" variant="outline" size="sm" onClick={() => void reconciliation.refetch()}>Retry reconciliation</Button> : null}
            </div>
          ) : null}
          <p role="status" className="text-xs">
            {reportLoading ? 'Checking current report data…' :
              !reportScopeReady ? 'Current trip and account could not be verified.' :
                'Export uses only verified shared, non-archived expense records. Missing or partial evidence is labeled in the report.'}
          </p>
          <Button type="button" variant="outline" size="sm" disabled={!isAuthenticated || reportLoading}
            onClick={() => void refreshReport()}>
            Refresh report data
          </Button>
          <textarea
            readOnly
            aria-label="Text report preview"
            value={reportText}
            rows={5}
            onFocus={(e) => e.currentTarget.select()}
            className="w-full rounded-xl border p-2.5 text-xs font-mono"
            style={{
              borderColor: 'var(--token-semantic-colors-border-default)',
              backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
              color: 'var(--token-semantic-colors-text-secondary)',
            }}
          />
        </div>
      </Modal>

      {/* Native-Parity Share Plan (Blueprint) Modal */}
      <PublishBlueprintModal
        isOpen={publishBlueprintOpen}
        onClose={() => setPublishBlueprintOpen(false)}
        trip={trip}
      />
    </div>
  );
}
