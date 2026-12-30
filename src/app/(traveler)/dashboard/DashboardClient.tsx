'use client';

import React, { useMemo, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { formatCurrency } from '@/lib/formatters';
import { SimpleBarChart } from '@/components/charts/Charts';
import {
  ExploreSkylineArtwork,
} from '@/components/dashboard/DashboardArtwork';
import { ThemeBackdrop } from '@/components/theming/ThemeBackdrop';
import { useDashboardSeasonalTheme } from '@/hooks/useSeasonalThemes';
import { useThemeStore } from '@/stores/theme.store';
import { JoinedTripBanner } from '@/components/dashboard/JoinedTripBanner';
import { MoneyOverviewWidget } from '@/components/dashboard/MoneyOverviewWidget';
import { NewUserDashboard } from '@/components/dashboard/NewUserDashboard';
import { TripCarousel } from '@/components/dashboard/TripCarousel';
import { BalanceBreakdownModal } from '@/components/finance/BalanceBreakdownModal';
import { CurrencyBalances } from '@/components/finance/CurrencyBalances';
import { useAuth } from '@/features/auth/AuthContext';
import { dashboardApi } from '@/api/dashboard';
import { getDashboardActionRoute } from '@/lib/dashboardNavigation';
import { useDashboard, readDashboardResponse } from '@/hooks/useDashboard';
import { ActionCenterPreview } from '@/components/dashboard/ActionCenterPreview';
import { currentCollaborationScope } from '@/hooks/useInvitations';
import { sameNotificationScope } from '@/lib/notificationReview';
import { useUserJourneyState } from '@/hooks/useUserJourneyState';
import { AppIcon, type AppIconName } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { useCardSurfaceClass } from '@/design-system/components/GlassCard';
import { ExecutiveBalanceCard } from '@/design-system/components/ExecutiveBalanceCard';
import {
  EmptyState,
  ProgressBar,
  Skeleton,
} from '@/design-system/components/Feedback';
import { Avatar } from '@/design-system/components/Primitives';
import { ScrollableTabs } from '@/design-system/components/SegmentedControl';
import { TransactionTimeline } from '@/design-system/components/TransactionTimeline';
import { Typography } from '@/design-system/components/Typography';

type DashboardTab = 'spending' | 'activity' | 'travel';

const NUMERIC_STYLE: React.CSSProperties = {
  fontFamily: 'var(--token-semantic-typography-numeric-family)',
  fontVariantNumeric: 'var(--token-semantic-typography-currency-variant)',
};

const CATEGORY_CONFIG: Record<string, { icon: AppIconName; label: string }> = {
  food: { icon: 'utensils', label: 'Food & Dining' },
  stay: { icon: 'hotel', label: 'Accommodation' },
  transport: { icon: 'car', label: 'Transport' },
  activity: { icon: 'zap', label: 'Activities' },
  shopping: { icon: 'shopping-bag', label: 'Shopping' },
  health: { icon: 'heart-pulse', label: 'Health' },
  bills: { icon: 'file-text', label: 'Bills' },
  other: { icon: 'tag', label: 'Other' },
};

const QUICK_ACTION_CONFIG: Array<{
  id: string;
  icon: AppIconName;
  label: string;
  sub: string;
  route: string;
}> = [
  {
    id: 'expense',
    icon: 'plus-circle',
    label: 'Add Expense',
    sub: 'Log a cost',
    route: '/expenses/create',
  },
  {
    id: 'trip',
    icon: 'map-pin',
    label: 'New Trip',
    sub: 'Plan a trip',
    route: '/trips/create',
  },
  {
    id: 'settle',
    icon: 'users',
    label: 'Settle Up',
    sub: 'Split & settle',
    route: '/settlements',
  },
  {
    id: 'analytics',
    icon: 'bar-chart-2',
    label: 'Analytics',
    sub: 'View insights',
    route: '/analytics',
  },
];

const emptySubscribe = () => () => {};

function getGreeting(): { text: string } {
  const hour = new Date().getHours();
  if (hour < 6) return { text: 'Good Night' };
  if (hour < 12) return { text: 'Good Morning' };
  if (hour < 17) return { text: 'Good Afternoon' };
  if (hour < 21) return { text: 'Good Evening' };
  return { text: 'Good Night' };
}

export function DashboardClient() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const [refreshing, setRefreshing] = useState(false);
  const [showBreakdownModal, setShowBreakdownModal] = useState(false);
  const [dashboardTab, setDashboardTab] = useState<DashboardTab>('spending');

  const firstName =
    user?.displayName?.split(' ')[0] ||
    user?.name?.split(' ')[0] ||
    'Traveler';

  const journey = useUserJourneyState();
  const isDarkSurface = useThemeStore((s) => s.isDark);
  const greetingSurfaceClass = useCardSurfaceClass();
  const backgroundType = useThemeStore((s) => s.backgroundType);
  const backgroundColor = useThemeStore((s) => s.backgroundColor);
  const backgroundImage = useThemeStore((s) => s.backgroundImage);
  const backgroundVideo = useThemeStore((s) => s.backgroundVideo);
  const seasonalThemesEnabled = useThemeStore((s) => s.seasonalThemesEnabled);
  const hasExplicitUserWallpaper =
    (backgroundType === 'image' && Boolean(backgroundImage)) ||
    (backgroundType === 'video' && Boolean(backgroundVideo)) ||
    (backgroundType === 'color' && Boolean(backgroundColor));
  const { data: dashboardSeasonalTheme } = useDashboardSeasonalTheme(
    !hasExplicitUserWallpaper && seasonalThemesEnabled,
  );
  const greeting = isHydrated ? getGreeting() : { text: 'Welcome back' };
  const dashboardFilters = useMemo(
    () => ({ sections: 'balances,trips,analytics,actions' }),
    [],
  );
  const dashboardQuery = useDashboard(dashboardFilters);

  const balances = dashboardQuery.data?.balances;
  const mixed = balances?.status === 'mixed' || (balances?.byCurrency?.length ?? 0) > 1;
  const rawMonthlyTrend = mixed ? undefined : dashboardQuery.data?.monthlyTrend;
  const categories = mixed ? [] : dashboardQuery.data?.categories ?? [];
  const activeTrips = dashboardQuery.data?.activeTrips ?? [];
  const recentlyCompleted = dashboardQuery.data?.recentlyCompleted ?? [];
  const rawRecentExpenses = dashboardQuery.data?.recentExpenses;
  const pendingActions = dashboardQuery.data?.pendingActions ?? [];
  const quickStats = dashboardQuery.data?.quickStats;

  const recentExpenses = useMemo(
    () => rawRecentExpenses ?? [],
    [rawRecentExpenses],
  );

  const totalOwed = balances?.totalOwed ?? 0;
  const totalLent = balances?.totalLent ?? 0;
  const netBalance = balances?.netBalance ?? 0;
  const baseCurrency = balances?.baseCurrency ?? 'INR';

  const activityItems = useMemo(
    () =>
      recentExpenses.slice(0, 6).map((expense, index) => {
        const isYouPaid = expense.direction === 'you_paid';
        const category = CATEGORY_CONFIG[expense.category] || CATEGORY_CONFIG.other;
        const hasBaseAmount = expense.amountBase !== undefined;

        return {
          id: expense._id || expense.id || `${expense.title}-${expense.date}-${index}`,
          source: expense,
          title: expense.title || 'Expense',
          date: expense.date,
          amount:
            expense.amountBase ??
            expense.amountLocal ??
            expense.amount ??
            0,
          currency: hasBaseAmount
            ? expense.baseCurrency || baseCurrency
            : expense.localCurrency || expense.currency || baseCurrency,
          category: expense.category,
          categoryLabel: category.label,
          detail: `${expense.tripTitle || 'Trip'} · ${
            isYouPaid ? 'You paid' : `${expense.paidByName || 'Other'} paid`
          }`,
          direction: isYouPaid ? ('credit' as const) : ('debit' as const),
        };
      }),
    [recentExpenses, baseCurrency],
  );

  const trendChartData = useMemo(() => {
    const entries = rawMonthlyTrend ?? [];
    if (entries.length === 0) return [];
    const byKey = new Map<string, { label: string; total: number }>();
    const parsedMonths: Array<{ year: number; month: number }> = [];

    for (const entry of entries) {
      const raw = entry.month || '';
      const match = /^(\d{4})-(\d{2})/.exec(raw);
      const label = entry.monthName || (raw ? raw.slice(5) : '');
      if (match) {
        const year = Number(match[1]);
        const m = Number(match[2]);
        byKey.set(`${year}-${String(m).padStart(2, '0')}`, {
          label:
            entry.monthName ||
            new Date(year, m - 1, 1).toLocaleString('en-US', {
              month: 'short',
            }),
          total: entry.total || 0,
        });
        parsedMonths.push({ year, month: m });
      } else if (label) {
        byKey.set(label, { label, total: entry.total || 0 });
      }
    }

    if (parsedMonths.length >= 2) {
      parsedMonths.sort((a, b) => a.year * 12 + a.month - (b.year * 12 + b.month));
      const end = parsedMonths[parsedMonths.length - 1];
      const filled: Array<{ label: string; value: number; color: string }> = [];
      const startIdx = Math.max(
        parsedMonths[0].year * 12 + parsedMonths[0].month,
        end.year * 12 + end.month - 5,
      );
      for (let idx = startIdx; idx <= end.year * 12 + end.month; idx += 1) {
        const y = Math.floor((idx - 1) / 12);
        const m = ((idx - 1) % 12) + 1;
        const key = `${y}-${String(m).padStart(2, '0')}`;
        const hit = byKey.get(key);
        filled.push({
          label:
            hit?.label ||
            new Date(y, m - 1, 1).toLocaleString('en-US', {
              month: 'short',
            }),
          value: hit?.total || 0,
          color: 'var(--token-semantic-colors-interaction-primary-default)',
        });
      }
      return filled;
    }

    return entries.slice(-6).map((month) => ({
      label: month.monthName || (month.month ? month.month.slice(5) : ''),
      value: month.total || 0,
      color: 'var(--token-semantic-colors-interaction-primary-default)',
    }));
  }, [rawMonthlyTrend]);

  const trendPeriodTotal = useMemo(
    () => trendChartData.reduce((sum, item) => sum + item.value, 0),
    [trendChartData],
  );

  const mostExpensiveTripId =
    quickStats?.mostExpensiveTrip?.tripId ||
    quickStats?.mostExpensiveTrip?._id;

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const response = await dashboardApi.getDashboard({
        sections: 'balances,trips,analytics,actions',
        refresh: '1',
      });
      if(!sameNotificationScope(dashboardQuery.scope,currentCollaborationScope()))return;
      queryClient.setQueryData(dashboardQuery.queryKey,readDashboardResponse(response,'quickStats'));
      await Promise.all([
        queryClient.invalidateQueries({queryKey:['notifications']}),
        queryClient.invalidateQueries({queryKey:['reminders']}),
        queryClient.refetchQueries({
          queryKey: ['finance', 'overview'],
          type: 'active',
        }),
        queryClient.refetchQueries({
          queryKey: ['settlements'],
          type: 'active',
        }),
        queryClient.refetchQueries({
          queryKey: ['ledger'],
          type: 'active',
        }),
      ]);
    } catch {
      if(sameNotificationScope(dashboardQuery.scope,currentCollaborationScope()))void dashboardQuery.refetch();
    } finally {
      setRefreshing(false);
    }
  };

  // The account-scoped query only exposes a successful current response. Keep
  // navigation usable while it loads, without treating missing data as zero.
  const dashboardUnavailable = !dashboardQuery.data;
  const dashboardFailed = dashboardQuery.isError && !dashboardQuery.isFetching && !refreshing;
  const hasVerifiedBalance = Boolean(
    balances && typeof balances.baseCurrency === 'string' && /^[A-Z]{3}$/.test(balances.baseCurrency) &&
    [balances.totalOwed, balances.totalLent, balances.netBalance].every(
      amount => typeof amount === 'number' && Number.isFinite(amount),
    ),
  );
  const hasVerifiedCurrencyGroups = Boolean(
    Array.isArray(balances?.byCurrency) && balances.byCurrency.length > 0 &&
    balances.byCurrency.every(group => typeof group.baseCurrency === 'string' &&
      /^[A-Z]{3}$/.test(group.baseCurrency) &&
      [group.totalOwed, group.totalLent, group.netBalance].every(
        amount => typeof amount === 'number' && Number.isFinite(amount),
      )),
  );

  const tripsToDisplay = activeTrips.length > 0 ? activeTrips : recentlyCompleted;

  return (
    <div data-testid="travel-command-center" className="space-y-4">
      {/* Greeting & Quick Utility Header */}
      <section
        className={`workspace-page-hero relative isolate overflow-hidden ${greetingSurfaceClass}`}
        style={{ borderRadius: 'var(--token-semantic-radii-card)' }}
      >
        <ThemeBackdrop
          surface="dashboard"
          theme={dashboardSeasonalTheme}
          userWallpaperActive={hasExplicitUserWallpaper}
          seasonalDisabled={!seasonalThemesEnabled}
          fadeTo="raised"
          isDarkSurface={isDarkSurface}
        />

        <div className="workspace-page-hero-body relative z-10">
          <div className="workspace-page-hero-copy">
            <Typography
              variant="bodySm"
              color="textSecondary"
              weight="medium"
            >
              {greeting.text},
            </Typography>
            <h1
              className="font-extrabold tracking-tight"
              style={{
                fontFamily: 'var(--token-semantic-typography-display-family)',
                fontSize: 'var(--workspace-hero-title-size)',
                lineHeight: 'var(--token-primitive-line-height-tight)',
                color: 'var(--token-semantic-colors-text-primary)',
              }}
            >
              {firstName}{' '}
              <span aria-hidden="true" className="inline-block">
                👋
              </span>
            </h1>
            <Typography variant="caption" color="textSecondary" weight="medium">
              Plan trips. Split bills. Travel better.
            </Typography>
            <div
              aria-hidden="true"
              className="mt-1.5 h-0.5 w-28 rounded-full"
              style={{
                background:
                  'linear-gradient(90deg, var(--token-semantic-colors-interaction-primary-default) 0%, transparent 100%)',
              }}
            />
          </div>

          <div className="workspace-page-hero-actions">
            <Button
              variant="outline"
              size="sm"
              onClick={() => router.push('/trips')}
              aria-label="Search trips"
              leftIcon={<AppIcon name="search" size={14} />}
            >
              Search
            </Button>
            <Button
              variant="outline"
              size="sm"
              isLoading={refreshing}
              onClick={() => void handleRefresh()}
              aria-label="Refresh dashboard"
              leftIcon={<AppIcon name="refresh-cw" size={14} />}
            >
              Refresh
            </Button>
          </div>
        </div>
      </section>

      {dashboardUnavailable ? (
        <section className="space-y-4" aria-labelledby="dashboard-readiness-heading">
          <Card variant="outlined" padding="md">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div role={dashboardFailed ? 'alert' : 'status'} aria-live="polite">
                <Typography id="dashboard-readiness-heading" variant="subtitle" weight="bold">
                  {dashboardFailed ? 'Dashboard temporarily unavailable' : 'Loading your dashboard'}
                </Typography>
                <Typography variant="bodySm" color="textSecondary">
                  {dashboardFailed
                    ? 'Your trips and financial totals could not be verified. You can retry or continue to another page.'
                    : 'Checking your trips and balances. You can still navigate while this loads.'}
                </Typography>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={() => router.push('/trips')}>My trips</Button>
                {dashboardFailed ? (
                  <Button variant="primary" size="sm" onClick={() => void handleRefresh()} isLoading={refreshing}>
                    Retry dashboard
                  </Button>
                ) : null}
              </div>
            </div>
          </Card>
          {!dashboardFailed ? (
            <div aria-hidden="true" className="space-y-4">
              <Skeleton height={128} />
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                <Skeleton height={224} className="lg:col-span-7" />
                <Skeleton height={224} className="lg:col-span-5" />
              </div>
              <Skeleton height={132} />
            </div>
          ) : null}
        </section>
      ) : journey.isNewUser ? (
        <div className="space-y-5">
          {journey.joinedTrip ? (
            <JoinedTripBanner
              trip={journey.joinedTrip}
              onDismiss={journey.dismissOnboarding}
            />
          ) : null}
          {journey.createdTrip && !journey.joinedTrip ? (
            <JoinedTripBanner
              trip={journey.createdTrip}
              onDismiss={journey.dismissOnboarding}
            />
          ) : null}
          <NewUserDashboard
            firstName={firstName}
            checklist={journey.checklist}
            completedCount={journey.completedCount}
            totalChecklistCount={journey.totalChecklistCount}
            progressPercent={journey.progressPercent}
            hasTrips={journey.hasTrips}
            onDismiss={journey.dismissOnboarding}
          />
        </div>
      ) : (
        <>
          <ActionCenterPreview />
          {/* Pending Action Alerts */}
          {pendingActions.length > 0 ? (
            <div aria-label="Pending actions" className="grid gap-2.5" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 16rem), 1fr))' }}>
              {pendingActions.map((action, i) => {
                const isUrgent = action.priority === 'urgent';
                const targetRoute = getDashboardActionRoute(action);
                return (
                  <button
                    key={`${action.actionType}-${i}`}
                    type="button"
                    onClick={() => router.push(targetRoute)}
                    className="flex min-w-0 w-full cursor-pointer items-center gap-2.5 border px-3 py-2 text-left transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2"
                    style={{
                      borderRadius: 'var(--token-semantic-radii-control)',
                      backgroundColor: isUrgent
                        ? 'var(--token-semantic-colors-feedback-error-background)'
                        : 'var(--token-semantic-colors-surface-raised)',
                      borderColor: isUrgent
                        ? 'var(--token-semantic-colors-feedback-error-border)'
                        : 'var(--token-semantic-colors-border-default)',
                      outlineColor: 'var(--token-semantic-colors-focus-ring)',
                    }}
                  >
                    <div
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center border"
                      style={{
                        borderRadius: 'var(--token-semantic-radii-control)',
                        backgroundColor: isUrgent
                          ? 'var(--token-semantic-colors-surface-raised)'
                          : 'var(--token-semantic-colors-feedback-warning-background)',
                        borderColor: isUrgent
                          ? 'var(--token-semantic-colors-feedback-error-border)'
                          : 'var(--token-semantic-colors-feedback-warning-border)',
                        color: isUrgent
                          ? 'var(--token-semantic-colors-feedback-error-text)'
                          : 'var(--token-semantic-colors-feedback-warning-text)',
                      }}
                    >
                      <AppIcon
                        name={isUrgent ? 'triangle-alert' : 'bell'}
                        size={15}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <Typography variant="bodySm" weight="bold" color="textPrimary" className="[overflow-wrap:anywhere]">
                        {action.title}
                      </Typography>
                      <Typography variant="caption" color="textSecondary" className="[overflow-wrap:anywhere]">
                        {action.message}
                      </Typography>
                    </div>
                    {action.count && action.count > 0 ? (
                      <Badge
                        variant={isUrgent ? 'danger' : 'warning'}
                        size="sm"
                        label={String(action.count)}
                      />
                    ) : null}
                    <AppIcon
                      name="chevron-right"
                      size={15}
                      className="shrink-0"
                      color="var(--token-semantic-colors-text-tertiary)"
                    />
                  </button>
                );
              })}
            </div>
          ) : null}

          {/* Travel workspace: the trip is the lead surface, balances and shortcuts stay alongside. */}
          <section data-testid="dashboard-primary-grid" aria-label="Trips, balances and quick actions" className="grid min-w-0 grid-cols-1 items-stretch gap-4 xl:grid-cols-12 xl:items-start">
            <div className={'flex min-w-0 flex-col xl:col-span-7' + (tripsToDisplay.length === 1 && !mixed && hasVerifiedBalance && !dashboardQuery.isError ? ' xl:self-stretch' : '')}>
              <TripCarousel
                trips={tripsToDisplay.slice(0, 8)}
                isActiveList={activeTrips.length > 0}
                baseCurrency={baseCurrency}
                isLoading={dashboardQuery.isPending && !dashboardQuery.data}
                isError={dashboardQuery.isError && !dashboardQuery.data}
                onRetry={() => void dashboardQuery.refetch()}
                onOpenTrip={(id) => router.push(`/trips/${id}`)}
                onOpenFinance={() => router.push('/finance')}
                onCreateTrip={() => router.push('/trips/create')}
                onSeeAll={() => router.push('/trips')}
              />
            </div>

            <div className="flex min-w-0 flex-col gap-3 xl:col-span-5">
              <div className="min-w-0">
              {mixed && hasVerifiedCurrencyGroups ? <CurrencyBalances groups={balances?.byCurrency ?? []} /> : !mixed && hasVerifiedBalance ? <ExecutiveBalanceCard
                netBalance={netBalance}
                totalOwed={totalOwed}
                totalLent={totalLent}
                currency={baseCurrency}
                onPressExplain={() => setShowBreakdownModal(true)}
                compactLayout
              /> : (
                <Card variant="outlined" padding="md" className="h-full" role="status">
                  <Typography variant="subtitle" weight="bold">Balances unavailable</Typography>
                  <Typography variant="bodySm" color="textSecondary">Current totals could not be verified. Retry before using these figures.</Typography>
                  <Button variant="outline" size="sm" className="mt-3" onClick={() => void handleRefresh()} isLoading={refreshing}>Retry balances</Button>
                </Card>
              )}
            </div>

            <Card
              variant="outlined"
              padding="sm"
              aria-labelledby="quick-actions-heading"
              className="@container flex min-w-0 flex-col gap-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="grid h-7 w-7 shrink-0 place-items-center border"
                    style={{
                      borderRadius: 'var(--token-semantic-radii-control)',
                      borderColor: 'var(--token-semantic-colors-border-subtle)',
                      backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
                      color: 'var(--token-semantic-colors-interaction-primary-default)',
                    }}
                  >
                    <AppIcon name="zap" size={14} />
                  </span>
                  <Typography
                    id="quick-actions-heading"
                    variant="subtitle"
                    weight="bold"
                    color="textPrimary"
                  >
                    Quick Actions
                  </Typography>
                </div>

                <button
                  type="button"
                  onClick={() => router.push('/quick-actions')}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2"
                  style={{
                    color: 'var(--token-semantic-colors-text-link)',
                    outlineColor: 'var(--token-semantic-colors-focus-ring)',
                  }}
                >
                  <span>View All</span>
                  <AppIcon name="arrow-right" size={13} />
                </button>
              </div>

              <div className="grid auto-rows-fr grid-cols-2 gap-2 @min-[36rem]:grid-cols-4">
                {QUICK_ACTION_CONFIG.map((action) => (
                  <button
                    key={action.id}
                    type="button"
                    onClick={() => router.push(action.route)}
                    className="flex min-w-0 cursor-pointer flex-col items-start gap-2 border p-2.5 text-left transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 @min-[20rem]:flex-row @min-[20rem]:items-center @min-[20rem]:py-1.5 @min-[36rem]:p-2.5 @min-[36rem]:flex-col @min-[36rem]:items-start"
                    style={{
                      borderRadius: 'var(--token-semantic-radii-control)',
                      borderColor: 'var(--token-semantic-colors-border-subtle)',
                      backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                      outlineColor: 'var(--token-semantic-colors-focus-ring)',
                    }}
                  >
                    <div className="flex w-full min-w-0 items-center justify-between @min-[20rem]:w-auto @min-[36rem]:w-full">
                      <span
                        aria-hidden="true"
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center border"
                        style={{
                          borderRadius: 'var(--token-semantic-radii-control)',
                          backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
                          borderColor: 'var(--token-semantic-colors-border-subtle)',
                          color: 'var(--token-semantic-colors-interaction-primary-default)',
                        }}
                      >
                        <AppIcon name={action.icon} size={16} />
                      </span>
                      <AppIcon
                        name="chevron-right"
                        size={14}
                        color="var(--token-semantic-colors-text-tertiary)"
                        className="shrink-0 @min-[20rem]:hidden @min-[36rem]:inline-flex"
                      />
                    </div>
                    <div className="min-w-0">
                      <Typography
                        variant="bodySm"
                        weight="bold"
                        color="textPrimary"
                        className="break-normal"
                      >
                        {action.label}
                      </Typography>
                      <Typography
                        variant="caption"
                        color="textSecondary"
                        className="break-normal"
                      >
                        {action.sub}
                      </Typography>
                    </div>
                  </button>
                ))}
              </div>
            </Card>
            </div>
          </section>

          {/* Monthly Finance Overview */}
          <MoneyOverviewWidget />

          {/* Insights, Recent Activity & Spending Analytics Tabs */}
          <section className="space-y-3.5">
            <Card variant="outlined" padding="sm">
              <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
                <div className="px-1">
                  <Typography variant="h3" weight="bold" color="textPrimary">
                    Your dashboard
                  </Typography>
                  <Typography variant="caption" color="textSecondary">
                    Switch between spending, activity, and travel insights.
                  </Typography>
                </div>
                <ScrollableTabs<DashboardTab>
                  tabs={[
                    { key: 'spending', label: 'Spending', icon: 'bar-chart-2' },
                    {
                      key: 'activity',
                      label: 'Activity',
                      icon: 'receipt',
                      count: recentExpenses.length,
                    },
                    { key: 'travel', label: 'Travel insights', icon: 'compass' },
                  ]}
                  activeKey={dashboardTab}
                  onChange={setDashboardTab}
                  size="sm"
                  appearance="primary"
                  ariaLabel="Dashboard sections"
                />
              </div>
            </Card>

            {dashboardTab === 'spending' ? (
              <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-12">
                <div className="lg:col-span-7">
                  <Card
                    variant="outlined"
                    padding="md"
                    pattern="card"
                    patternDensity="minimal"
                    className="flex h-full min-w-0 flex-col gap-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Typography variant="subtitle" weight="bold" color="textPrimary">
                            Monthly Spending Trend
                          </Typography>
                          {trendPeriodTotal > 0 ? (
                            <Badge variant="neutral" size="sm">
                              {formatCurrency(trendPeriodTotal, baseCurrency)}
                            </Badge>
                          ) : null}
                        </div>
                        <Typography variant="caption" color="textSecondary">
                          Shared trip spending across recent months
                        </Typography>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => router.push('/analytics')}
                        rightIcon={<AppIcon name="arrow-right" size={14} />}
                      >
                        Analytics
                      </Button>
                    </div>

                    {trendChartData.length > 0 ? (
                      <SimpleBarChart data={trendChartData} height={160} />
                    ) : (
                      <EmptyState
                        compact
                        contained={false}
                        icon="bar-chart-2"
                        title="No spending trend yet"
                        description="Shared expenses will build your monthly spending history."
                        actionLabel="Add Expense"
                        onAction={() => router.push('/expenses/create')}
                      />
                    )}
                  </Card>
                </div>

                <div className="lg:col-span-5">
                  <Card
                    variant="outlined"
                    padding="md"
                    className="flex h-full min-w-0 flex-col gap-3"
                  >
                    <div>
                      <Typography variant="subtitle" weight="bold" color="textPrimary">
                        Spending Breakdown
                      </Typography>
                      <Typography variant="caption" color="textSecondary">
                        Top expense categories by share
                      </Typography>
                    </div>

                    {categories.length > 0 ? (
                      <div className="space-y-2.5">
                        {categories.slice(0, 6).map((category, index) => {
                          const config =
                            CATEGORY_CONFIG[category.category] ||
                            CATEGORY_CONFIG.other;
                          const pct = Math.round(category.percentage || 0);
                          return (
                            <div key={category.category} className="space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex min-w-0 items-center gap-2">
                                  <AppIcon
                                    name={config.icon}
                                    size={14}
                                    className="shrink-0"
                                    color="var(--token-semantic-colors-interaction-primary-default)"
                                  />
                                  <Typography
                                    variant="caption"
                                    weight="semibold"
                                    color="textPrimary"
                                    truncate
                                  >
                                    {config.label}
                                  </Typography>
                                </div>
                                <span
                                  className="shrink-0 text-xs font-bold tabular-nums"
                                  style={{
                                    ...NUMERIC_STYLE,
                                    color: 'var(--token-semantic-colors-text-primary)',
                                  }}
                                >
                                  {formatCurrency(
                                    category.totalAmount || 0,
                                    baseCurrency,
                                  )}
                                  {pct > 0 ? (
                                    <span
                                      className="ml-1 font-medium"
                                      style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                                    >
                                      ({pct}%)
                                    </span>
                                  ) : null}
                                </span>
                              </div>
                              <ProgressBar
                                progress={(category.percentage || 0) / 100}
                                variant={index === 0 ? 'accent' : 'default'}
                              />
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <EmptyState
                        compact
                        contained={false}
                        icon="tag"
                        title="No category data yet"
                        description="Expense categories will appear here as you log costs."
                      />
                    )}
                  </Card>
                </div>
              </div>
            ) : null}

            {dashboardTab === 'activity' ? (
              <Card variant="outlined" padding="md" className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <Typography variant="subtitle" weight="bold" color="textPrimary">
                      Recent Activity
                    </Typography>
                    <Typography variant="caption" color="textSecondary">
                      Your latest trip expenses, grouped by date and time.
                    </Typography>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => router.push('/expenses')}
                    rightIcon={<AppIcon name="arrow-right" size={14} />}
                  >
                    View All
                  </Button>
                </div>

                {activityItems.length > 0 ? (
                  <TransactionTimeline
                    items={activityItems}
                    newestFirst
                    contained={false}
                    onItemClick={(expense) => {
                      const id = expense._id || expense.id;
                      if (id) router.push(`/expenses/${id}`);
                    }}
                  />
                ) : (
                  <EmptyState
                    compact
                    contained={false}
                    icon="receipt"
                    title="No recent expenses"
                    description="Log a shared expense inside a trip to see activity here."
                    actionLabel="Log Expense"
                    onAction={() => router.push('/expenses/create')}
                  />
                )}
              </Card>
            ) : null}

            {dashboardTab === 'travel' ? (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {quickStats?.favoriteBuddy ? (
                  <Card
                    variant="outlined"
                    padding="md"
                    className="flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <Typography variant="overline" weight="bold" color="textTertiary">
                        TOP TRAVEL COMPANION
                      </Typography>
                      <Typography variant="subtitle" weight="bold" color="textPrimary">
                        Travel Companion Highlight
                      </Typography>
                    </div>
                    <div
                      className="flex items-center gap-3 border p-3"
                      style={{
                        borderRadius: 'var(--token-semantic-radii-control)',
                        borderColor: 'var(--token-semantic-colors-border-subtle)',
                        backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                      }}
                    >
                      <Avatar
                        url={
                          quickStats.favoriteBuddy.photoURL ||
                          quickStats.favoriteBuddy.avatar
                        }
                        fallback={
                          quickStats.favoriteBuddy.displayName?.charAt(0) || '?'
                        }
                        size="md"
                      />
                      <div className="min-w-0">
                        <Typography
                          variant="bodySm"
                          weight="bold"
                          color="textPrimary"
                          truncate
                        >
                          {quickStats.favoriteBuddy.displayName ||
                            'Your travel companion'}
                        </Typography>
                        <Typography variant="caption" color="textSecondary">
                          Most frequent expense collaborator
                        </Typography>
                      </div>
                    </div>
                  </Card>
                ) : null}

                {quickStats?.mostExpensiveTrip ? (
                  <Card
                    variant="outlined"
                    padding="md"
                    className="flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <Typography variant="overline" weight="bold" color="textTertiary">
                        HIGHEST EXPENDITURE TRIP
                      </Typography>
                      <Typography variant="subtitle" weight="bold" color="textPrimary" truncate>
                        {quickStats.mostExpensiveTrip.title || 'Trip'}
                      </Typography>
                      <p
                        className="pt-1 text-2xl font-extrabold tracking-tight tabular-nums"
                        style={{
                          ...NUMERIC_STYLE,
                          color: 'var(--token-semantic-colors-interaction-primary-default)',
                        }}
                      >
                        {formatCurrency(
                          quickStats.mostExpensiveTrip.totalSpent || 0,
                          quickStats.mostExpensiveTrip.baseCurrency || baseCurrency,
                        )}
                      </p>
                    </div>
                    <div>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          if (mostExpensiveTripId) {
                            router.push(`/trips/${mostExpensiveTripId}`);
                          }
                        }}
                        rightIcon={<AppIcon name="arrow-right" size={14} />}
                        disabled={!mostExpensiveTripId}
                      >
                        View Trip
                      </Button>
                    </div>
                  </Card>
                ) : null}

                {!quickStats?.favoriteBuddy &&
                !quickStats?.mostExpensiveTrip ? (
                  <Card variant="outlined" padding="lg" className="md:col-span-2">
                    <EmptyState
                      icon="compass"
                      title="Travel insights are on the way"
                      description="Trip and companion highlights will appear after you travel with your crew."
                      actionLabel="Explore Trips"
                      onAction={() => router.push('/trips')}
                    />
                  </Card>
                ) : null}
              </div>
            ) : null}
          </section>

          {/* Travel More, Spend Smarter Promo Banner */}
          <Card
            variant="outlined"
            padding="md"
            interactive
            pattern="hero"
            patternDensity="minimal"
            onPress={() => router.push('/discover')}
            className="relative isolate overflow-hidden"
            style={{
              borderColor: 'var(--token-semantic-colors-border-default)',
            }}
          >
            <ExploreSkylineArtwork />

            <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <div
                  aria-hidden="true"
                  className="inline-flex shrink-0 items-center justify-center border"
                  style={{
                    width: 'var(--token-semantic-sizes-avatar-md)',
                    height: 'var(--token-semantic-sizes-avatar-md)',
                    borderRadius: 'var(--token-semantic-radii-control)',
                    backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
                    borderColor: 'var(--token-semantic-colors-border-subtle)',
                    color: 'var(--token-semantic-colors-interaction-primary-default)',
                  }}
                >
                  <AppIcon name="plane" size={18} />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Typography
                      variant="subtitle"
                      weight="bold"
                      color="textPrimary"
                    >
                      Travel More, Spend Smarter
                    </Typography>
                    <Badge variant="verified" size="sm" label="Verified" />
                  </div>
                  <Typography variant="caption" color="textSecondary" truncate>
                    {activeTrips[0]?.destination
                      ? `Curated stays, dining & experiences in ${activeTrips[0].destination}`
                      : 'Your perfect travel companion — stays, dining & local gems'}
                  </Typography>
                </div>
              </div>

              <span
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold"
                style={{
                  backgroundColor:
                    'var(--token-semantic-colors-interaction-primary-default)',
                  color: 'var(--token-semantic-colors-interaction-on-primary)',
                }}
              >
                <span>Explore</span>
                <AppIcon name="arrow-right" size={14} />
              </span>
            </div>
          </Card>
        </>
      )}

      <BalanceBreakdownModal
        visible={!dashboardUnavailable && !mixed && hasVerifiedBalance && showBreakdownModal}
        onClose={() => setShowBreakdownModal(false)}
        currency={baseCurrency}
      />
    </div>
  );
}
// 'use client';

// import React, { useState, useSyncExternalStore } from 'react';
// import { useRouter } from 'next/navigation';
// import { useQueryClient } from '@tanstack/react-query';
// import { formatCurrency } from '@/lib/formatters';
// import { SimpleBarChart } from '@/components/charts/Charts';
// import {
//   ExploreSkylineArtwork,
//   HeroHorizonBackdrop,
// } from '@/components/dashboard/DashboardArtwork';
// import { BackgroundPattern } from '@/components/background-patterns';
// import { JoinedTripBanner } from '@/components/dashboard/JoinedTripBanner';
// import { MoneyOverviewWidget } from '@/components/dashboard/MoneyOverviewWidget';
// import { NewUserDashboard } from '@/components/dashboard/NewUserDashboard';
// import { TripCarousel } from '@/components/dashboard/TripCarousel';
// import { BalanceBreakdownModal } from '@/components/finance/BalanceBreakdownModal';
// import { useAuth } from '@/features/auth/AuthContext';
// import { queryKeys } from '@/hooks/queryKeys';
// import { useDashboard } from '@/hooks/useDashboard';
// import { useUserJourneyState } from '@/hooks/useUserJourneyState';
// import { AppIcon, type AppIconName } from '@/design-system/components/AppIcon';
// import { Badge } from '@/design-system/components/Badge';
// import { Button } from '@/design-system/components/Button';
// import { Card } from '@/design-system/components/Card';
// import { ExecutiveBalanceCard } from '@/design-system/components/ExecutiveBalanceCard';
// import {
//   EmptyState,
//   ProgressBar,
//   Skeleton,
// } from '@/design-system/components/Feedback';
// import { GlassCard } from '@/design-system/components/GlassCard';
// import { Avatar } from '@/design-system/components/Primitives';
// import { ScrollableTabs } from '@/design-system/components/SegmentedControl';
// import { TransactionTimeline } from '@/design-system/components/TransactionTimeline';
// import { Typography } from '@/design-system/components/Typography';

// type DashboardTab = 'spending' | 'activity' | 'travel';

// const CATEGORY_CONFIG: Record<string, { icon: AppIconName; label: string }> = {
//   food: { icon: 'utensils', label: 'Food & Dining' },
//   stay: { icon: 'hotel', label: 'Accommodation' },
//   transport: { icon: 'car', label: 'Transport' },
//   activity: { icon: 'zap', label: 'Activities' },
//   shopping: { icon: 'shopping-bag', label: 'Shopping' },
//   health: { icon: 'heart-pulse', label: 'Health' },
//   bills: { icon: 'file-text', label: 'Bills' },
//   other: { icon: 'tag', label: 'Other' },
// };

// const QUICK_ACTION_CONFIG: Array<{
//   id: string;
//   icon: AppIconName;
//   label: string;
//   sub: string;
//   route: string;
// }> = [
//   {
//     id: 'expense',
//     icon: 'plus-circle',
//     label: 'Add Expense',
//     sub: 'Log your expense',
//     route: '/expenses/create',
//   },
//   {
//     id: 'trip',
//     icon: 'map-pin',
//     label: 'New Trip',
//     sub: 'Plan your next trip',
//     route: '/trips/create',
//   },
//   {
//     id: 'settle',
//     icon: 'users',
//     label: 'Settle Up',
//     sub: 'Split & settle bills',
//     route: '/settlements',
//   },
//   {
//     id: 'analytics',
//     icon: 'bar-chart-2',
//     label: 'Analytics',
//     sub: 'View insights',
//     route: '/analytics',
//   },
// ];

// const emptySubscribe = () => () => {};

// function getGreeting(): { text: string } {
//   const hour = new Date().getHours();
//   if (hour < 6) return { text: 'Good Night' };
//   if (hour < 12) return { text: 'Good Morning' };
//   if (hour < 17) return { text: 'Good Afternoon' };
//   if (hour < 21) return { text: 'Good Evening' };
//   return { text: 'Good Night' };
// }

// export function DashboardClient() {
//   const router = useRouter();
//   const queryClient = useQueryClient();
//   const { user } = useAuth();
//   const isHydrated = useSyncExternalStore(
//     emptySubscribe,
//     () => true,
//     () => false,
//   );
//   const [refreshing, setRefreshing] = useState(false);
//   const [showBreakdownModal, setShowBreakdownModal] = useState(false);
//   const [dashboardTab, setDashboardTab] = useState<DashboardTab>('spending');

//   const firstName =
//     user?.displayName?.split(' ')[0] ||
//     user?.name?.split(' ')[0] ||
//     'Traveler';

//   const journey = useUserJourneyState();
//   const greeting = isHydrated ? getGreeting() : { text: 'Welcome back' };
//   const { data, isPending, isLoading, isError, refetch } = useDashboard();

//   const balances = data?.balances;
//   const monthlyTrend = data?.monthlyTrend ?? [];
//   const categories = data?.categories ?? [];
//   const activeTrips = data?.activeTrips ?? [];
//   const recentlyCompleted = data?.recentlyCompleted ?? [];
//   const recentExpenses = data?.recentExpenses ?? [];
//   const pendingActions = data?.pendingActions ?? [];
//   const quickStats = data?.quickStats;

//   const totalOwed = balances?.totalOwed ?? 0;
//   const totalLent = balances?.totalLent ?? 0;
//   const netBalance = balances?.netBalance ?? data?.stats?.netBalance ?? 0;
//   const baseCurrency = balances?.baseCurrency ?? 'INR';

//   const activityItems = recentExpenses.slice(0, 6).map((expense, index) => {
//     const isYouPaid = expense.direction === 'you_paid';
//     const category = CATEGORY_CONFIG[expense.category] || CATEGORY_CONFIG.other;
//     const hasBaseAmount = expense.amountBase !== undefined;

//     return {
//       id: expense._id || expense.id || `${expense.title}-${expense.date}-${index}`,
//       source: expense,
//       title: expense.title || 'Expense',
//       date: expense.date,
//       amount:
//         expense.amountBase ??
//         expense.amountLocal ??
//         expense.amount ??
//         0,
//       currency: hasBaseAmount
//         ? expense.baseCurrency || baseCurrency
//         : expense.localCurrency || expense.currency || baseCurrency,
//       category: expense.category,
//       categoryLabel: category.label,
//       detail: `${expense.tripTitle || 'Trip'} · ${
//         isYouPaid ? 'You paid' : `${expense.paidByName || 'Other'} paid`
//       }`,
//       direction: isYouPaid ? ('credit' as const) : ('debit' as const),
//     };
//   });

//   const mostExpensiveTripId =
//     quickStats?.mostExpensiveTrip?.tripId ||
//     quickStats?.mostExpensiveTrip?._id;

//   const handleRefresh = async () => {
//     setRefreshing(true);
//     try {
//       await Promise.all([
//         refetch(),
//         queryClient.invalidateQueries({ queryKey: queryKeys.trips.all }),
//         queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
//         queryClient.invalidateQueries({ queryKey: ['finance', 'overview'] }),
//       ]);
//     } finally {
//       setRefreshing(false);
//     }
//   };

//   const hasCachedSummary = Boolean(data && (data.quickStats || data.balances));
//   if ((!isHydrated || isPending || isLoading) && !refreshing && !hasCachedSummary) {
//     return (
//       <div className="space-y-5">
//         <Skeleton height={138} />
//         <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
//           <Skeleton height={220} className="lg:col-span-7" />
//           <div className="grid grid-cols-2 gap-2.5 lg:col-span-5">
//             <Skeleton height={86} />
//             <Skeleton height={86} />
//             <Skeleton height={86} />
//             <Skeleton height={86} />
//           </div>
//         </div>
//         <Skeleton height={132} />
//         <Skeleton height={100} />
//       </div>
//     );
//   }

//   const tripsToDisplay = activeTrips.length > 0 ? activeTrips : recentlyCompleted;

//   return (
//     <div className="space-y-5">
//       {/* Atmospheric Greeting & Quick Utility Bar */}
//       <section
//         className="relative isolate overflow-hidden border px-4 py-4 sm:px-6 sm:py-5"
//         style={{
//           borderRadius: 'var(--token-semantic-radii-card)',
//           backgroundColor:
//             'color-mix(in oklab, var(--token-semantic-colors-surface-raised) 88%, transparent)',
//           borderColor: 'var(--token-semantic-colors-border-subtle)',
//           boxShadow: 'var(--token-semantic-shadows-card)',
//         }}
//       >
//         <HeroHorizonBackdrop />
//         <BackgroundPattern
//           variant="hero"
//           density="subtle"
//           className="absolute inset-0 z-0"
//         />

//         <div className="relative z-10 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
//           <div className="max-w-xl space-y-1">
//             <Typography
//               variant="bodySm"
//               color="textSecondary"
//               weight="medium"
//             >
//               {greeting.text},
//             </Typography>
//             <h1
//               className="font-extrabold tracking-tight"
//               style={{
//                 fontFamily: 'var(--token-semantic-typography-display-family)',
//                 fontSize: 'clamp(1.65rem, 1.3rem + 1.4vw, 2.35rem)',
//                 lineHeight: 'var(--token-primitive-line-height-tight)',
//                 color: 'var(--token-semantic-colors-text-primary)',
//               }}
//             >
//               {firstName}{' '}
//               <span aria-hidden="true" className="inline-block">
//                 👋
//               </span>
//             </h1>
//             <Typography variant="caption" color="textSecondary" weight="medium">
//               Plan trips. Split bills. Travel better.
//             </Typography>
//             <div
//               aria-hidden="true"
//               className="mt-1.5 h-0.5 w-28 rounded-full"
//               style={{
//                 background:
//                   'linear-gradient(90deg, var(--token-semantic-colors-interaction-primary-default) 0%, transparent 100%)',
//               }}
//             />
//           </div>

//           <div className="flex items-center gap-2 shrink-0">
//             <Button
//               variant="glass"
//               size="sm"
//               onClick={() => router.push('/trips')}
//               aria-label="Search trips"
//               leftIcon={<AppIcon name="search" size={15} />}
//               style={{ borderRadius: 'var(--token-semantic-radii-pill)' }}
//             >
//               Search
//             </Button>
//             <Button
//               variant="glass"
//               size="sm"
//               loading={refreshing}
//               onClick={() => void handleRefresh()}
//               aria-label="Refresh dashboard"
//               leftIcon={<AppIcon name="refresh-cw" size={15} />}
//               style={{ borderRadius: 'var(--token-semantic-radii-pill)' }}
//             >
//               Refresh
//             </Button>
//           </div>
//         </div>
//       </section>

//       {journey.isNewUser ? (
//         <div className="space-y-5">
//           {journey.joinedTrip ? (
//             <JoinedTripBanner
//               trip={journey.joinedTrip}
//               onDismiss={journey.dismissOnboarding}
//             />
//           ) : null}
//           {journey.createdTrip && !journey.joinedTrip ? (
//             <JoinedTripBanner
//               trip={journey.createdTrip}
//               onDismiss={journey.dismissOnboarding}
//             />
//           ) : null}
//           <NewUserDashboard
//             firstName={firstName}
//             checklist={journey.checklist}
//             completedCount={journey.completedCount}
//             totalChecklistCount={journey.totalChecklistCount}
//             progressPercent={journey.progressPercent}
//             hasTrips={journey.hasTrips}
//             onDismiss={journey.dismissOnboarding}
//           />
//         </div>
//       ) : (
//         <>
//           {/* Pending Action Alerts */}
//           {pendingActions.length > 0 ? (
//             <div className="flex flex-wrap gap-2">
//               {pendingActions.map((action, i) => {
//                 const isUrgent = action.priority === 'urgent';
//                 const targetRoute =
//                   action.actionType === 'view_analytics'
//                     ? '/analytics'
//                     : action.actionType === 'view_you_owe'
//                       ? '/settlements?tab=payable'
//                       : '/settlements';
//                 return (
//                   <button
//                     key={`${action.actionType}-${i}`}
//                     type="button"
//                     onClick={() => router.push(targetRoute)}
//                     className="flex w-full max-w-full items-center gap-2.5 border p-2.5 text-left transition-opacity hover:opacity-90 cursor-pointer sm:w-fit sm:max-w-lg focus-visible:outline-2 focus-visible:outline-offset-2"
//                     style={{
//                       borderRadius: 'var(--token-semantic-radii-card)',
//                       backgroundColor:
//                         'color-mix(in oklab, var(--token-semantic-colors-surface-raised) 88%, transparent)',
//                       borderColor: isUrgent
//                         ? 'color-mix(in oklab, var(--token-semantic-colors-feedback-danger) 35%, var(--token-semantic-colors-border-default))'
//                         : 'var(--token-semantic-colors-border-default)',
//                       outlineColor: 'var(--token-semantic-colors-focus-ring)',
//                     }}
//                   >
//                     <div
//                       className="inline-flex shrink-0 items-center justify-center rounded-xl p-2"
//                       style={{
//                         backgroundColor: isUrgent
//                           ? 'var(--token-semantic-colors-feedback-error-background)'
//                           : 'var(--token-semantic-colors-feedback-warning-background)',
//                         color: isUrgent
//                           ? 'var(--token-semantic-colors-feedback-danger)'
//                           : 'var(--token-semantic-colors-feedback-warning)',
//                       }}
//                     >
//                       <AppIcon
//                         name={isUrgent ? 'triangle-alert' : 'bell'}
//                         size={16}
//                       />
//                     </div>
//                     <div className="min-w-0 flex-1">
//                       <Typography variant="bodySm" weight="semibold" color="textPrimary" truncate>
//                         {action.title}
//                       </Typography>
//                       <Typography variant="caption" color="textSecondary" truncate>
//                         {action.message}
//                       </Typography>
//                     </div>
//                     {action.count && action.count > 0 ? (
//                       <Badge
//                         variant={isUrgent ? 'danger' : 'warning'}
//                         label={String(action.count)}
//                       />
//                     ) : null}
//                     <AppIcon
//                       name="chevron-right"
//                       size={15}
//                       color="var(--token-semantic-colors-text-tertiary)"
//                     />
//                   </button>
//                 );
//               })}
//             </div>
//           ) : null}

//           {/* Compact Horizontal Swipeable Trip Carousel */}
//           <TripCarousel
//             trips={tripsToDisplay.slice(0, 8)}
//             isActiveList={activeTrips.length > 0}
//             baseCurrency={baseCurrency}
//             isLoading={isPending && !hasCachedSummary}
//             isError={isError && !data}
//             onRetry={() => void refetch()}
//             onOpenTrip={(id) => router.push(`/trips/${id}`)}
//             onOpenFinance={() => router.push('/finance')}
//             onCreateTrip={() => router.push('/trips/create')}
//             onSeeAll={() => router.push('/trips')}
//           />

//           {/* Financial Summary (7 cols) + Quick Actions 2x2 Grid (5 cols) */}
//           <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-12">
//             <div className="lg:col-span-7">
//               <ExecutiveBalanceCard
//                 netBalance={netBalance}
//                 totalOwed={totalOwed}
//                 totalLent={totalLent}
//                 currency={baseCurrency}
//                 onPressExplain={() => setShowBreakdownModal(true)}
//                 className="h-full"
//               />
//             </div>

//             <section
//               aria-labelledby="quick-actions-heading"
//               className="flex flex-col gap-3 lg:col-span-5"
//             >
//               <div
//                 className="flex items-center justify-between gap-2 rounded-xl border px-3 py-2 backdrop-blur-md"
//                 style={{
//                   backgroundColor:
//                     'color-mix(in oklab, var(--token-semantic-colors-surface-raised) 82%, transparent)',
//                   borderColor: 'var(--token-semantic-colors-border-subtle)',
//                 }}
//               >
//                 <div className="flex items-center gap-2">
//                   <AppIcon
//                     name="zap"
//                     size={16}
//                     color="var(--token-semantic-colors-interaction-primary-default)"
//                   />
//                   <Typography
//                     id="quick-actions-heading"
//                     variant="title"
//                     weight="bold"
//                     color="textPrimary"
//                   >
//                     Quick Actions
//                   </Typography>
//                 </div>
//                 <button
//                   type="button"
//                   onClick={() => router.push('/quick-actions')}
//                   className="inline-flex items-center gap-1 text-xs font-semibold cursor-pointer rounded-lg px-1.5 py-1 transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2"
//                   style={{
//                     color: 'var(--token-semantic-colors-text-link)',
//                     outlineColor: 'var(--token-semantic-colors-focus-ring)',
//                   }}
//                 >
//                   <span>View All</span>
//                   <AppIcon name="arrow-right" size={14} />
//                 </button>
//               </div>

//               <div className="grid flex-1 grid-cols-2 gap-2.5">
//                 {QUICK_ACTION_CONFIG.map((action) => (
//                   <GlassCard
//                     key={action.id}
//                     variant="medium"
//                     padding="sm"
//                     interactive
//                     onPress={() => router.push(action.route)}
//                     className="flex items-center justify-between gap-1.5 sm:gap-2"
//                   >
//                     <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-2.5">
//                       <div
//                         aria-hidden="true"
//                         className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border sm:h-9 sm:w-9"
//                         style={{
//                           backgroundColor:
//                             'color-mix(in oklab, var(--token-semantic-colors-interaction-primary-default) 16%, transparent)',
//                           borderColor:
//                             'color-mix(in oklab, var(--token-semantic-colors-interaction-primary-default) 28%, transparent)',
//                           color:
//                             'var(--token-semantic-colors-interaction-primary-default)',
//                         }}
//                       >
//                         <AppIcon name={action.icon} size={16} />
//                       </div>
//                       <div className="min-w-0 flex-1">
//                         <Typography
//                           variant="bodySm"
//                           weight="bold"
//                           color="textPrimary"
//                           truncate
//                         >
//                           {action.label}
//                         </Typography>
//                         <Typography
//                           variant="caption"
//                           color="textSecondary"
//                           truncate
//                         >
//                           {action.sub}
//                         </Typography>
//                       </div>
//                     </div>
//                     <AppIcon
//                       name="chevron-right"
//                       size={14}
//                       color="var(--token-semantic-colors-text-tertiary)"
//                       className="hidden shrink-0 sm:inline-flex"
//                     />
//                   </GlassCard>
//                 ))}
//               </div>
//             </section>
//           </div>

//           {/* Monthly Finance Overview */}
//           <MoneyOverviewWidget />

//           {/* Insights, Recent Activity & Spending Analytics Tabs */}
//           <section className="space-y-3">
//             <div
//               className="flex flex-col items-start justify-between gap-3 rounded-2xl border px-4 py-3 backdrop-blur-md sm:flex-row sm:items-center"
//               style={{
//                 backgroundColor:
//                   'color-mix(in oklab, var(--token-semantic-colors-surface-raised) 84%, transparent)',
//                 borderColor: 'var(--token-semantic-colors-border-subtle)',
//               }}
//             >
//               <div>
//                 <Typography variant="h3" weight="bold" color="textPrimary">
//                   Your dashboard
//                 </Typography>
//                 <Typography variant="caption" color="textSecondary">
//                   Switch between spending, activity, and travel insights.
//                 </Typography>
//               </div>
//               <ScrollableTabs<DashboardTab>
//                 tabs={[
//                   { key: 'spending', label: 'Spending', icon: 'bar-chart-2' },
//                   {
//                     key: 'activity',
//                     label: 'Activity',
//                     icon: 'receipt',
//                     count: recentExpenses.length,
//                   },
//                   { key: 'travel', label: 'Travel insights', icon: 'compass' },
//                 ]}
//                 activeKey={dashboardTab}
//                 onChange={setDashboardTab}
//                 size="sm"
//                 appearance="primary"
//                 ariaLabel="Dashboard sections"
//               />
//             </div>

//             {dashboardTab === 'spending' ? (
//               <div className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-12">
//                 <div className="lg:col-span-7">
//                   <GlassCard padding="md" pattern="card" patternDensity="subtle" className="flex h-full flex-col justify-between space-y-3">
//                     <div className="flex items-center justify-between gap-3">
//                       <Typography variant="subtitle" weight="bold" color="textPrimary">
//                         Monthly Spending Trend
//                       </Typography>
//                       <Button
//                         variant="ghost"
//                         size="sm"
//                         onClick={() => router.push('/analytics')}
//                         rightIcon={<AppIcon name="arrow-right" size={14} />}
//                       >
//                         Analytics
//                       </Button>
//                     </div>
//                     {monthlyTrend.length > 0 ? (
//                       <SimpleBarChart
//                         data={(() => {
//                           const byKey = new Map<string, { label: string; total: number }>();
//                           const parsedMonths: Array<{ year: number; month: number }> = [];
//                           for (const entry of monthlyTrend) {
//                             const raw = entry.month || '';
//                             const match = /^(\d{4})-(\d{2})/.exec(raw);
//                             const label =
//                               entry.monthName || (raw ? raw.slice(5) : '');
//                             if (match) {
//                               const year = Number(match[1]);
//                               const m = Number(match[2]);
//                               byKey.set(`${year}-${String(m).padStart(2, '0')}`, {
//                                 label:
//                                   entry.monthName ||
//                                   new Date(year, m - 1, 1).toLocaleString('en-US', {
//                                     month: 'short',
//                                   }),
//                                 total: entry.total || 0,
//                               });
//                               parsedMonths.push({ year, month: m });
//                             } else if (label) {
//                               byKey.set(label, { label, total: entry.total || 0 });
//                             }
//                           }
//                           if (parsedMonths.length >= 2) {
//                             parsedMonths.sort((a, b) => a.year * 12 + a.month - (b.year * 12 + b.month));
//                             const end = parsedMonths[parsedMonths.length - 1];
//                             const filled: Array<{ label: string; value: number; color: string }> = [];
//                             const startIdx = Math.max(
//                               parsedMonths[0].year * 12 + parsedMonths[0].month,
//                               end.year * 12 + end.month - 5,
//                             );
//                             for (let idx = startIdx; idx <= end.year * 12 + end.month; idx += 1) {
//                               const y = Math.floor((idx - 1) / 12);
//                               const m = ((idx - 1) % 12) + 1;
//                               const key = `${y}-${String(m).padStart(2, '0')}`;
//                               const hit = byKey.get(key);
//                               filled.push({
//                                 label:
//                                   hit?.label ||
//                                   new Date(y, m - 1, 1).toLocaleString('en-US', {
//                                     month: 'short',
//                                   }),
//                                 value: hit?.total || 0,
//                                 color:
//                                   'var(--token-semantic-colors-interaction-primary-default)',
//                               });
//                             }
//                             return filled;
//                           }
//                           return monthlyTrend.slice(-6).map((month) => ({
//                             label:
//                               month.monthName ||
//                               (month.month ? month.month.slice(5) : ''),
//                             value: month.total || 0,
//                             color:
//                               'var(--token-semantic-colors-interaction-primary-default)',
//                           }));
//                         })()}
//                         height={150}
//                       />
//                     ) : (
//                       <EmptyState
//                         icon="bar-chart-2"
//                         title="No spending trend yet"
//                         description="Shared expenses will build your monthly spending history."
//                         actionLabel="Add Expense"
//                         onAction={() => router.push('/expenses/create')}
//                       />
//                     )}
//                   </GlassCard>
//                 </div>

//                 <div className="lg:col-span-5">
//                   <Card variant="soft" padding="md" className="flex h-full flex-col justify-between space-y-3">
//                     <Typography variant="subtitle" weight="bold" color="textPrimary">
//                       Spending Breakdown
//                     </Typography>
//                     {categories.length > 0 ? (
//                       <div className="space-y-3">
//                         {categories.slice(0, 6).map((category, index) => {
//                           const config =
//                             CATEGORY_CONFIG[category.category] ||
//                             CATEGORY_CONFIG.other;
//                           return (
//                             <div key={category.category} className="space-y-1.5">
//                               <div className="flex items-center justify-between gap-2">
//                                 <div className="flex min-w-0 items-center gap-2">
//                                   <AppIcon
//                                     name={config.icon}
//                                     size={15}
//                                     color="var(--token-semantic-colors-interaction-primary-default)"
//                                   />
//                                   <Typography
//                                     variant="caption"
//                                     weight="semibold"
//                                     color="textPrimary"
//                                     truncate
//                                   >
//                                     {config.label}
//                                   </Typography>
//                                 </div>
//                                 <Typography
//                                   variant="caption"
//                                   weight="bold"
//                                   color="textPrimary"
//                                 >
//                                   {formatCurrency(
//                                     category.totalAmount || 0,
//                                     baseCurrency,
//                                   )}
//                                 </Typography>
//                               </div>
//                               <ProgressBar
//                                 progress={(category.percentage || 0) / 100}
//                                 variant={index === 0 ? 'accent' : 'default'}
//                               />
//                             </div>
//                           );
//                         })}
//                       </div>
//                     ) : (
//                       <EmptyState
//                         icon="tag"
//                         title="No category data yet"
//                         description="Expense categories will appear here as you log costs."
//                       />
//                     )}
//                   </Card>
//                 </div>
//               </div>
//             ) : null}

//             {dashboardTab === 'activity' ? (
//               <GlassCard padding="lg" className="space-y-4">
//                 <div className="flex items-center justify-between gap-3">
//                   <div>
//                     <Typography variant="subtitle" weight="bold" color="textPrimary">
//                       Recent Activity
//                     </Typography>
//                     <Typography variant="caption" color="textSecondary">
//                       Your latest trip expenses, grouped by date and time.
//                     </Typography>
//                   </div>
//                   <Button
//                     variant="ghost"
//                     size="sm"
//                     onClick={() => router.push('/expenses')}
//                     rightIcon={<AppIcon name="arrow-right" size={14} />}
//                   >
//                     View All
//                   </Button>
//                 </div>

//                 {activityItems.length > 0 ? (
//                   <TransactionTimeline
//                     items={activityItems}
//                     newestFirst
//                     contained={false}
//                     onItemClick={(expense) => {
//                       const id = expense._id || expense.id;
//                       if (id) router.push(`/expenses/${id}`);
//                     }}
//                   />
//                 ) : (
//                   <EmptyState
//                     icon="receipt"
//                     title="No recent expenses"
//                     description="Log a shared expense inside a trip to see activity here."
//                     actionLabel="Log Expense"
//                     onAction={() => router.push('/expenses/create')}
//                   />
//                 )}
//               </GlassCard>
//             ) : null}

//             {dashboardTab === 'travel' ? (
//               <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
//                 {quickStats?.favoriteBuddy ? (
//                   <GlassCard padding="lg" className="space-y-4">
//                     <Typography variant="subtitle" weight="bold" color="textPrimary">
//                       Travel Companion Highlight
//                     </Typography>
//                     <div className="flex items-center gap-3">
//                       <Avatar
//                         url={
//                           quickStats.favoriteBuddy.photoURL ||
//                           quickStats.favoriteBuddy.avatar
//                         }
//                         fallback={
//                           quickStats.favoriteBuddy.displayName?.charAt(0) || '?'
//                         }
//                         size="md"
//                       />
//                       <div className="min-w-0">
//                         <Typography
//                           variant="bodySm"
//                           weight="bold"
//                           color="textPrimary"
//                           truncate
//                         >
//                           {quickStats.favoriteBuddy.displayName ||
//                             'Your travel companion'}
//                         </Typography>
//                         <Typography variant="caption" color="textTertiary">
//                           Most frequent expense collaborator
//                         </Typography>
//                       </div>
//                     </div>
//                   </GlassCard>
//                 ) : null}

//                 {quickStats?.mostExpensiveTrip ? (
//                   <Card variant="outlined" padding="lg" className="space-y-3">
//                     <Typography variant="caption" color="textTertiary">
//                       HIGHEST EXPENDITURE TRIP
//                     </Typography>
//                     <Typography variant="subtitle" weight="bold" color="textPrimary">
//                       {quickStats.mostExpensiveTrip.title || 'Trip'}
//                     </Typography>
//                     <Typography variant="h3" weight="bold" color="primary">
//                       {formatCurrency(
//                         quickStats.mostExpensiveTrip.totalSpent || 0,
//                         quickStats.mostExpensiveTrip.baseCurrency || baseCurrency,
//                       )}
//                     </Typography>
//                     <Button
//                       variant="ghost"
//                       size="sm"
//                       onClick={() => {
//                         if (mostExpensiveTripId) {
//                           router.push(`/trips/${mostExpensiveTripId}`);
//                         }
//                       }}
//                       rightIcon={<AppIcon name="arrow-right" size={14} />}
//                       disabled={!mostExpensiveTripId}
//                     >
//                       View Trip
//                     </Button>
//                   </Card>
//                 ) : null}

//                 {!quickStats?.favoriteBuddy &&
//                 !quickStats?.mostExpensiveTrip ? (
//                   <Card variant="outlined" padding="lg">
//                     <EmptyState
//                       icon="compass"
//                       title="Travel insights are on the way"
//                       description="Trip and companion highlights will appear after you travel with your crew."
//                       actionLabel="Explore Trips"
//                       onAction={() => router.push('/trips')}
//                     />
//                   </Card>
//                 ) : null}
//               </div>
//             ) : null}
//           </section>

//           {/* Travel More, Spend Smarter Promo Banner */}
//           <GlassCard
//             variant="medium"
//             padding="md"
//             pressable
//             pattern="hero"
//             patternDensity="subtle"
//             onPress={() => router.push('/discover')}
//             className="relative overflow-hidden"
//             style={{
//               background:
//                 'linear-gradient(120deg, var(--token-semantic-colors-surface-raised) 0%, color-mix(in oklab, var(--token-semantic-colors-interaction-primary-default) 14%, var(--token-semantic-colors-surface-overlay)) 100%)',
//               borderColor:
//                 'color-mix(in oklab, var(--token-semantic-colors-interaction-primary-default) 24%, var(--token-semantic-colors-border-default))',
//             }}
//           >
//             <ExploreSkylineArtwork />

//             <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
//               <div className="flex min-w-0 flex-1 items-center gap-3">
//                 <div
//                   aria-hidden="true"
//                   className="inline-flex shrink-0 items-center justify-center rounded-full border"
//                   style={{
//                     width: 'var(--token-semantic-sizes-avatar-md)',
//                     height: 'var(--token-semantic-sizes-avatar-md)',
//                     backgroundColor:
//                       'color-mix(in oklab, var(--token-semantic-colors-interaction-primary-default) 16%, transparent)',
//                     borderColor:
//                       'color-mix(in oklab, var(--token-semantic-colors-interaction-primary-default) 28%, transparent)',
//                     color:
//                       'var(--token-semantic-colors-interaction-primary-default)',
//                   }}
//                 >
//                   <AppIcon name="plane" size={19} />
//                 </div>
//                 <div className="min-w-0">
//                   <div className="flex flex-wrap items-center gap-2">
//                     <Typography
//                       variant="subtitle"
//                       weight="bold"
//                       color="textPrimary"
//                     >
//                       Travel More, Spend Smarter
//                     </Typography>
//                     <Badge variant="verified" size="sm" label="Verified" />
//                   </div>
//                   <Typography variant="caption" color="textSecondary" truncate>
//                     {activeTrips[0]?.destination
//                       ? `Curated stays, dining & experiences in ${activeTrips[0].destination}`
//                       : 'Your perfect travel companion — stays, dining & local gems'}
//                   </Typography>
//                 </div>
//               </div>

//               <span
//                 className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold shadow-sm"
//                 style={{
//                   backgroundColor:
//                     'var(--token-semantic-colors-interaction-primary-default)',
//                   color: 'var(--token-semantic-colors-interaction-on-primary)',
//                 }}
//               >
//                 <span>Explore</span>
//                 <AppIcon name="arrow-right" size={14} />
//               </span>
//             </div>
//           </GlassCard>
//         </>
//       )}

//       <BalanceBreakdownModal
//         visible={showBreakdownModal}
//         onClose={() => setShowBreakdownModal(false)}
//         currency={baseCurrency}
//       />
//     </div>
//   );
// }
