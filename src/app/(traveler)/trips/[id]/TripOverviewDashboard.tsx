'use client';

import React, { useMemo, useState } from 'react';
import { useTripAnalytics } from '@/hooks/useExpenses';
import { formatCurrency, getCategoryMeta } from '@/lib/formatters';
import type { IExpense } from '@/types/expense.types';
import type { ITrip, ITripMember } from '@/types/trip.types';
import { TripExpenseTimeline } from './TripExpenseTimeline';
import {
  computeTripOverviewSnapshot,
  expenseAmountInBase,
  getTripLengthDays,
} from './tripOverviewSnapshot';
import { getRealDestinationStops } from './tripDestinationUtils';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Button } from '@/design-system/components/Button';
import { GlassCard } from '@/design-system/components/GlassCard';
import { ScrollableTabs } from '@/design-system/components/SegmentedControl';
import { SimpleBarChart, SimpleDonut } from '@/components/charts/Charts';

type OverviewTab = 'budget' | 'categories' | 'activity';
type DateRange = 'all' | 'recent';

interface TripOverviewDashboardProps {
  tripId: string;
  trip: ITrip;
  plannedBudget?: number;
  planningProgressOverall?: number;
  pendingSettlementsCount?: number;
  pendingSettlementAmount?: number;
  settlementStatus?: 'ready' | 'loading' | 'unavailable' | 'stale';
  expenses: IExpense[];
  expensesLoading?: boolean;
  expensesFetching?: boolean;
  expensesComplete?: boolean;
  expensesError?: boolean;
  onRetryExpenses?: () => void;
  members: ITripMember[];
  onExpenseClick: (expense: IExpense) => void;
  onAddExpense: () => void;
  onViewAllExpenses: () => void;
  onOpenStops?: () => void;
  onOpenSettlement?: () => void;
  onOpenPlanner?: () => void;
}

const CATEGORY_COLORS: Record<string, string> = {
  stay: '#ff5a36',
  food: '#ffb64d',
  transport: '#66b8e7',
  activity: '#33c995',
  entertainment: '#9271e8',
  shopping: '#e989bd',
  groceries: '#61b992',
  health: '#e36d75',
  other: '#aeb8c4',
};

const CATEGORY_LABELS: Record<string, string> = {
  stay: 'Accommodation',
  food: 'Food',
  transport: 'Transport',
  activity: 'Activities',
  entertainment: 'Entertainment',
  shopping: 'Shopping',
  groceries: 'Groceries',
  health: 'Health',
  other: 'Other',
};

function getCategoryLabel(category: string): string {
  return CATEGORY_LABELS[category] || getCategoryMeta(category).label;
}

export function TripOverviewDashboard({
  tripId,
  trip,
  plannedBudget,
  planningProgressOverall,
  pendingSettlementsCount = 0,
  pendingSettlementAmount = 0,
  settlementStatus = 'unavailable',
  expenses,
  expensesLoading = false,
  expensesFetching = false,
  expensesComplete = false,
  expensesError = false,
  onRetryExpenses,
  members,
  onExpenseClick,
  onAddExpense,
  onViewAllExpenses,
  onOpenStops,
  onOpenSettlement,
  onOpenPlanner,
}: TripOverviewDashboardProps) {
  const [activeTab, setActiveTab] = useState<OverviewTab>('budget');
  const [dateRange, setDateRange] = useState<DateRange>('all');
  const [recentCutoff, setRecentCutoff] = useState<number | null>(null);
  const {
    data: analyticsData,
    isLoading: analyticsLoading,
    isFetching: analyticsFetching,
    isError: analyticsError,
    refetch: refetchAnalytics,
  } = useTripAnalytics(tripId);

  const baseCurrency = trip.baseCurrency || 'INR';
  const totalBudget = trip.totalBudget || trip.budget || plannedBudget || 0;
  const tripDays = getTripLengthDays(trip.startDate, trip.endDate);

  const snapshot = useMemo(
    () =>
      computeTripOverviewSnapshot({
        tripTotalSpentBase: trip.totalSpentBase,
        tripStartDate: trip.startDate,
        expenses,
        expensesComplete,
        analyticsData,
        dateRange,
        recentCutoffMs: recentCutoff,
        expensesLoading,
        analyticsLoading,
        expensesError,
        analyticsError,
      }),
    [
      trip.totalSpentBase,
      trip.startDate,
      expenses,
      expensesComplete,
      analyticsData,
      dateRange,
      recentCutoff,
      expensesLoading,
      analyticsLoading,
      expensesError,
      analyticsError,
    ],
  );

  const {
    totalSpent,
    visibleExpenses,
    visibleSpent,
    ledgerTotalDiffers,
    categoryTotals,
    topCategory,
    topCategoryPercent,
    biggestExpense,
    dailyTrend,
    isInitialLoading,
    isExpensesPending,
  } = snapshot;
  const budgetPercent = totalBudget > 0 ? (totalSpent / totalBudget) * 100 : 0;
  const categoryTotalAmount = categoryTotals.reduce((sum, item) => sum + item.amount, 0);
  const hasReportError = (expensesError || analyticsError) && expenses.length === 0 && categoryTotals.length === 0;

  const donutData = categoryTotals.map((item) => ({
    label: getCategoryLabel(item.category),
    value: item.amount,
    percentage: categoryTotalAmount > 0 ? (item.amount / categoryTotalAmount) * 100 : 0,
    color: CATEGORY_COLORS[item.category] || CATEGORY_COLORS.other,
  }));
  const maxDailySpend = Math.max(...dailyTrend.map((item) => item.value), 1);
  const selectedTabLabel =
    activeTab === 'budget'
      ? 'Budget'
      : activeTab === 'categories'
        ? 'Categories'
        : 'Activity';

  return (
    <GlassCard
      variant="medium"
      padding="none"
      pattern="section"
      patternDensity="subtle"
      className="rounded-[28px] border"
      style={{
        borderColor: 'var(--token-semantic-colors-border-subtle)',
      }}
      role="region"
      aria-label="Trip spending overview"
    >
      <div className="chip-scroll-strip flex-nowrap justify-start gap-2 border-b px-4 py-3.5 sm:px-7">
        <ScrollableTabs<OverviewTab>
          tabs={[
            { key: 'budget', label: 'Budget' },
            { key: 'categories', label: 'Categories' },
            { key: 'activity', label: 'Activity' },
          ]}
          activeKey={activeTab}
          onChange={setActiveTab}
          size="sm"
          appearance="primary"
          ariaLabel="Trip overview"
          className="shrink-0"
        />

        <ScrollableTabs<DateRange>
          tabs={[
            { key: 'all', label: 'All trip' },
            { key: 'recent', label: 'Last 3 days' },
          ]}
          activeKey={dateRange}
          onChange={(range) => {
            if (range === 'recent') {
              setRecentCutoff(Date.now() - 3 * 86_400_000);
            }
            setDateRange(range);
          }}
          size="sm"
          appearance="primary"
          ariaLabel="Filter overview by date"
          className="shrink-0"
        />
      </div>

      {expensesFetching || analyticsFetching ? (
        <div role="status" className="px-5 py-2 text-xs" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
          Refreshing expenses and analytics — figures may reflect the last loaded snapshot.
        </div>
      ) : null}
      {!expensesComplete && !expensesLoading && !expensesError ? (
        <div role="status" className="px-5 py-2 text-xs" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
          Not all expense rows are verified as loaded. Activity and date-filtered amounts may be incomplete.
        </div>
      ) : null}
      {ledgerTotalDiffers && dateRange === 'all' ? (
        <div role="status" className="px-5 py-2 text-xs" style={{ color: 'var(--token-semantic-colors-feedback-warning-text)' }}>
          Recorded expenses: {formatCurrency(visibleSpent, baseCurrency)}. Trip spent reported by the server: {formatCurrency(totalSpent, baseCurrency)}.
          These totals differ; refresh or review the ledger before relying on the summary. No payment or adjustment is implied.
        </div>
      ) : null}
      {dateRange === 'recent' ? (
        <p className="px-5 py-2 text-xs" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
          {expensesComplete ? 'Last 3 days spent' : 'Loaded expenses in last 3 days'}: {formatCurrency(visibleSpent, baseCurrency)}. Trip budget remains all-time.
        </p>
      ) : null}
      {analyticsError || expensesError ? (
        <div
          className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-2.5 text-xs sm:px-7"
          style={{
            borderColor: 'var(--token-semantic-colors-border-subtle)',
            color: 'var(--token-semantic-colors-text-secondary)',
          }}
          role="status"
        >
          <span>
            {expensesError
              ? 'Some trip expenses could not be loaded. Summary values may be incomplete.'
              : 'Trip analytics are unavailable; showing the expense data currently loaded.'}
          </span>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              void refetchAnalytics();
              onRetryExpenses?.();
            }}
          >
            Retry
          </Button>
        </div>
      ) : null}

      <div className="p-4 sm:p-5">
        {activeTab === 'budget' ? (
          <div className="space-y-4">
            <div className="grid gap-4 lg:grid-cols-[1.2fr_0.9fr] lg:items-stretch">
              <div className="flex min-w-0 flex-col justify-between">
                <div>
                  <p
                    className="font-mono text-[10px] uppercase tracking-[0.2em]"
                    style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                  >
                    Trip budget
                  </p>
                  <div className="mt-1 flex flex-wrap items-baseline justify-between gap-2">
                    <p
                      className="text-2xl font-extrabold tracking-tight sm:text-[28px]"
                      style={{
                        color: 'var(--token-semantic-colors-text-primary)',
                        fontVariantNumeric: 'var(--token-domain-typography-currency-variant)',
                      }}
                    >
                      {totalBudget > 0 ? formatCurrency(totalBudget, baseCurrency) : 'No limit'}
                    </p>
                    {totalBudget > 0 ? (
                      <span
                        className="rounded-full border px-2.5 py-0.5 font-mono text-[9px] uppercase tracking-wider"
                        style={{
                          color: totalSpent > totalBudget
                            ? 'var(--token-semantic-colors-feedback-error-text)'
                            : 'var(--token-semantic-colors-feedback-success-text)',
                          backgroundColor: totalSpent > totalBudget
                            ? 'var(--token-semantic-colors-feedback-error-background)'
                            : 'var(--token-semantic-colors-feedback-success-background)',
                          borderColor: totalSpent > totalBudget
                            ? 'var(--token-semantic-colors-feedback-error-border)'
                            : 'var(--token-semantic-colors-feedback-success-border)',
                        }}
                      >
                        {totalSpent > totalBudget ? 'Over budget' : 'On track'}
                      </span>
                    ) : null}
                  </div>

                  <div
                    className="mt-2.5 h-2 overflow-hidden rounded-full border"
                    style={{
                      borderColor: 'var(--token-semantic-colors-border-subtle)',
                      backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                    }}
                    role="progressbar"
                    aria-label="Trip budget spent"
                    aria-valuenow={Math.min(Math.round(budgetPercent), 100)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${Math.min(Math.max(budgetPercent, 0), 100)}%`,
                        background:
                          'linear-gradient(90deg, var(--token-domain-colors-expense-category-stay), var(--token-semantic-colors-feedback-warning), var(--token-semantic-colors-feedback-success))',
                      }}
                    />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between gap-2 text-xs">
                    <span style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                      Trip spent <strong style={{ color: 'var(--token-semantic-colors-text-primary)' }}>{formatCurrency(totalSpent, baseCurrency)}</strong>
                    </span>
                    <span style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                      {totalBudget > totalSpent ? 'Remaining' : totalBudget > 0 ? 'Over by' : 'Budget'}
                      {' '}
                      <strong style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                        {totalBudget > 0
                          ? formatCurrency(Math.abs(totalBudget - totalSpent), baseCurrency)
                          : 'Not set'}
                      </strong>
                    </span>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <MetricTile
                    label="Plan average"
                    value={formatCurrency(totalSpent / tripDays, baseCurrency)}
                    detail={`${tripDays} day${tripDays === 1 ? '' : 's'} planned`}
                  />
                  <MetricTile
                    label="Top category"
                    value={
                      isInitialLoading
                        ? 'Loading…'
                        : topCategory
                          ? `${getCategoryMeta(topCategory.category).emoji} ${getCategoryLabel(topCategory.category)}`
                          : hasReportError
                            ? 'Unavailable'
                            : 'No expenses'
                    }
                    detail={
                      isInitialLoading
                        ? 'Syncing category spend'
                        : topCategory
                          ? `${topCategoryPercent}% of spend`
                          : hasReportError
                            ? 'Tap Retry above'
                            : 'Add an expense to begin'
                    }
                  />
                  <MetricTile
                    label="Biggest expense"
                    value={
                      (isInitialLoading || isExpensesPending) && !biggestExpense
                        ? 'Loading…'
                        : biggestExpense
                          ? formatCurrency(expenseAmountInBase(biggestExpense), baseCurrency)
                          : '—'
                    }
                    detail={
                      (isInitialLoading || isExpensesPending) && !biggestExpense
                        ? 'Loading trip expenses'
                        : biggestExpense?.title ||
                          biggestExpense?.description ||
                          (hasReportError ? 'Could not load expenses' : 'No expenses yet')
                    }
                  />
                </div>
              </div>

              <div
                className="flex min-h-[168px] min-w-0 flex-col justify-between rounded-[16px] border p-3.5 sm:p-4"
                style={{
                  borderColor: 'var(--token-semantic-colors-border-subtle)',
                  backgroundColor:
                    'color-mix(in oklab, var(--token-semantic-colors-surface-background) 52%, transparent)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <p
                    className="font-mono text-[10px] uppercase tracking-[0.18em]"
                    style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                  >
                    Daily spend · {dateRange === 'all' ? 'All trip' : 'Last 3 days'}
                  </p>
                  <AppIcon
                    name="bar-chart-2"
                    size={14}
                    color="var(--token-semantic-colors-text-tertiary)"
                  />
                </div>
                <div className="mt-2 flex flex-1 items-end">
                  {dailyTrend.length > 0 ? (
                    <SimpleBarChart
                      data={dailyTrend.map((item) => ({
                        ...item,
                        color: 'var(--token-domain-colors-expense-category-stay)',
                      }))}
                      maxValue={maxDailySpend}
                      height={116}
                      showValues={false}
                      caption="Daily trip expenses"
                    />
                  ) : isInitialLoading ? (
                    <p
                      className="w-full py-6 text-center text-xs"
                      style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                      role="status"
                    >
                      Loading daily spend…
                    </p>
                  ) : hasReportError ? (
                    <div className="flex w-full flex-col items-center justify-center gap-2 py-4 text-center">
                      <p
                        className="text-xs"
                        style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                      >
                        Could not load daily spend.
                      </p>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          void refetchAnalytics();
                          onRetryExpenses?.();
                        }}
                      >
                        Retry
                      </Button>
                    </div>
                  ) : (
                    <p
                      className="w-full py-6 text-center text-xs"
                      style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                    >
                      Daily spend will appear after expenses are added.
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Compact Overview Summary Strip (Stops · Settlements/Readiness · Latest Expenses) */}
            <div
              className="grid grid-cols-1 gap-3 border-t pt-3.5 md:grid-cols-3"
              style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
            >
              <div
                className="rounded-xl border p-3 flex flex-col justify-between gap-2"
                style={{
                  borderColor: 'var(--token-semantic-colors-border-subtle)',
                  backgroundColor:
                    'color-mix(in oklab, var(--token-semantic-colors-surface-background) 52%, transparent)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="font-mono text-[10px] uppercase tracking-[0.15em]"
                    style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                  >
                    Route &amp; Crew
                  </span>
                  {onOpenStops ? (
                    <button
                      type="button"
                      onClick={onOpenStops}
                      className="text-[11px] font-semibold cursor-pointer"
                      style={{ color: 'var(--token-semantic-colors-interaction-primary-default)' }}
                    >
                      Manage stops →
                    </button>
                  ) : null}
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  {(() => {
                    const realDestinationCount = getRealDestinationStops(
                      trip.stops ?? [],
                      trip.title,
                    ).length;
                    return (
                      <span className="text-sm font-bold" style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                        {realDestinationCount} destination{realDestinationCount === 1 ? '' : 's'}
                      </span>
                    );
                  })()}
                  <span className="text-xs" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                    {members.filter((m) => m.isActive !== false).length} member{members.filter((m) => m.isActive !== false).length === 1 ? '' : 's'} · {baseCurrency}
                  </span>
                </div>
              </div>

              <div
                className="rounded-xl border p-3 flex flex-col justify-between gap-2"
                style={{
                  borderColor: 'var(--token-semantic-colors-border-subtle)',
                  backgroundColor:
                    'color-mix(in oklab, var(--token-semantic-colors-surface-background) 52%, transparent)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="font-mono text-[10px] uppercase tracking-[0.15em]"
                    style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                  >
                    Settlement &amp; Plan
                  </span>
                  {onOpenSettlement ? (
                    <button
                      type="button"
                      onClick={onOpenSettlement}
                      className="text-[11px] font-semibold cursor-pointer"
                      style={{ color: 'var(--token-semantic-colors-interaction-primary-default)' }}
                    >
                      Settle up →
                    </button>
                  ) : onOpenPlanner ? (
                    <button
                      type="button"
                      onClick={onOpenPlanner}
                      className="text-[11px] font-semibold cursor-pointer"
                      style={{ color: 'var(--token-semantic-colors-interaction-primary-default)' }}
                    >
                      Planner →
                    </button>
                  ) : null}
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-bold tabular-nums" style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                    {settlementStatus !== 'ready' ? (settlementStatus === 'loading' ? 'Updating balances…' : settlementStatus === 'stale' ? 'Balances need recalculation' : 'Balances unavailable') : pendingSettlementsCount > 0
                      ? `${pendingSettlementsCount} open · ${formatCurrency(pendingSettlementAmount, baseCurrency)}`
                      : 'All settled'}
                  </span>
                  {typeof planningProgressOverall === 'number' ? (
                    <span className="text-xs" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                      {Math.round(planningProgressOverall)}% ready
                    </span>
                  ) : null}
                </div>
              </div>

              <div
                className="rounded-xl border p-3 flex flex-col justify-between gap-1.5"
                style={{
                  borderColor: 'var(--token-semantic-colors-border-subtle)',
                  backgroundColor:
                    'color-mix(in oklab, var(--token-semantic-colors-surface-background) 52%, transparent)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="font-mono text-[10px] uppercase tracking-[0.15em]"
                    style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                  >
                    Recent Expenses ({isExpensesPending && visibleExpenses.length === 0 ? '…' : visibleExpenses.length})
                  </span>
                  <button
                    type="button"
                    onClick={onViewAllExpenses}
                    className="text-[11px] font-semibold cursor-pointer"
                    style={{ color: 'var(--token-semantic-colors-interaction-primary-default)' }}
                  >
                    View all →
                  </button>
                </div>
                {visibleExpenses.length > 0 ? (
                  <div className="space-y-1">
                    {visibleExpenses.slice(0, 2).map((exp) => (
                      <button
                        key={exp._id}
                        type="button"
                        onClick={() => onExpenseClick(exp)}
                        className="flex w-full items-center justify-between gap-2 text-left text-xs hover:opacity-80 cursor-pointer"
                      >
                        <span className="truncate font-medium" style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                          {exp.title || exp.description || 'Expense'}
                        </span>
                        <span className="shrink-0 font-bold tabular-nums" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                          {formatCurrency(expenseAmountInBase(exp), baseCurrency)}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : isInitialLoading || isExpensesPending ? (
                  <p className="text-xs" style={{ color: 'var(--token-semantic-colors-text-tertiary)' }} role="status">
                    Loading recent expenses…
                  </p>
                ) : expensesError ? (
                  <p className="text-xs" style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}>
                    Could not load expenses.
                  </p>
                ) : (
                  <p className="text-xs" style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}>
                    No expenses recorded yet.
                  </p>
                )}
              </div>
            </div>
          </div>
        ) : null}

        {activeTab === 'categories' ? (
          categoryTotals.length > 0 ? (
            <div className="grid items-center gap-6 md:grid-cols-[220px_minmax(0,1fr)]">
              <div className="flex justify-center">
                <SimpleDonut
                  data={donutData}
                  size={190}
                  totalValue={`${Math.round(
                    (categoryTotals[0].amount / Math.max(categoryTotalAmount, 1)) * 100,
                  )}%`}
                  totalLabel={getCategoryLabel(categoryTotals[0].category)}
                  showLegend={false}
                  caption="Expense categories"
                />
              </div>
              <ul className="space-y-1">
                {categoryTotals.map((item, index) => {
                  const percentage =
                    categoryTotalAmount > 0
                      ? Math.round((item.amount / categoryTotalAmount) * 100)
                      : 0;
                  return (
                    <li
                      key={item.category}
                      className="flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3"
                      style={{
                        borderColor:
                          index === 0
                            ? 'var(--token-semantic-colors-border-default)'
                            : 'transparent',
                        backgroundColor:
                          index === 0
                            ? 'color-mix(in oklab, var(--token-semantic-colors-surface-background) 52%, transparent)'
                            : 'transparent',
                      }}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <span
                          className="h-3 w-3 shrink-0 rounded-full"
                          style={{
                            backgroundColor:
                              CATEGORY_COLORS[item.category] || CATEGORY_COLORS.other,
                          }}
                        />
                        <span
                          className="truncate text-sm font-semibold"
                          style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                        >
                          {getCategoryLabel(item.category)}
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-3">
                        <span
                          className="font-mono text-[10px]"
                          style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                        >
                          {percentage}%
                        </span>
                        <span
                          className="min-w-[78px] text-right text-sm font-bold"
                          style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                        >
                          {formatCurrency(item.amount, baseCurrency)}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : isInitialLoading ? (
            <OverviewStatusState message="Loading category breakdown…" />
          ) : hasReportError ? (
            <OverviewStatusState
              message="Could not load category breakdown."
              onRetry={() => {
                void refetchAnalytics();
                onRetryExpenses?.();
              }}
            />
          ) : (
            <EmptyAnalytics onAddExpense={onAddExpense} />
          )
        ) : null}

        {activeTab === 'activity' ? (
          <div>
            <div className="mb-2 flex items-center justify-between gap-3">
              <p
                className="font-mono text-[10px] uppercase tracking-[0.18em]"
                style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
              >
                Transactions · {dateRange === 'all' ? 'All trip' : 'Last 3 days'}
              </p>
              <Button variant="ghost" size="sm" onClick={onViewAllExpenses}>
                View all
              </Button>
            </div>
            {visibleExpenses.length > 0 ? (
              <TripExpenseTimeline
                expenses={[...visibleExpenses]
                  .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
                  .slice(0, 8)}
                members={members}
                tripStartDate={trip.startDate}
                tripEndDate={trip.endDate}
                onExpenseClick={onExpenseClick}
              />
            ) : isInitialLoading || isExpensesPending ? (
              <OverviewStatusState message="Loading recent transactions…" />
            ) : expensesError ? (
              <OverviewStatusState
                message="Could not load trip transactions."
                onRetry={() => {
                  void refetchAnalytics();
                  onRetryExpenses?.();
                }}
              />
            ) : (
              <EmptyAnalytics onAddExpense={onAddExpense} />
            )}
          </div>
        ) : null}
      </div>

      <div
        className="flex flex-wrap items-center justify-between gap-2 border-t px-5 py-3 text-xs sm:px-7"
        style={{
          borderColor: 'var(--token-semantic-colors-border-subtle)',
          color: 'var(--token-semantic-colors-text-tertiary)',
        }}
      >
        <span>
          {activeTab === 'activity'
            ? (isInitialLoading || isExpensesPending) && visibleExpenses.length === 0
              ? 'Loading transactions…'
              : `${visibleExpenses.length} loaded transaction${visibleExpenses.length === 1 ? '' : 's'}`
            : `${selectedTabLabel} · ${dateRange === 'all' ? 'All trip' : 'Last 3 days'}`}
        </span>
        <Button
          variant="ghost"
          size="sm"
          onClick={onAddExpense}
          leftIcon={<AppIcon name="plus" size={14} />}
        >
          Add expense
        </Button>
      </div>
    </GlassCard>
  );
}

function MetricTile({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail: string;
}) {
  return (
    <div
      className="min-w-0 rounded-xl border p-3"
      style={{
        borderColor: 'var(--token-semantic-colors-border-subtle)',
        backgroundColor:
          'color-mix(in oklab, var(--token-semantic-colors-surface-background) 52%, transparent)',
      }}
    >
      <p
        className="truncate font-mono text-[9px] uppercase tracking-[0.14em]"
        style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
      >
        {label}
      </p>
      <p
        className="mt-1 truncate text-sm font-bold"
        style={{ color: 'var(--token-semantic-colors-text-primary)' }}
      >
        {value}
      </p>
      <p
        className="mt-0.5 truncate text-[10px]"
        style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
      >
        {detail}
      </p>
    </div>
  );
}

function OverviewStatusState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-10 text-center" role="status">
      <p
        className="text-sm font-medium"
        style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
      >
        {message}
      </p>
      {onRetry ? (
        <Button variant="outline" size="sm" onClick={onRetry} className="mt-3">
          Retry
        </Button>
      ) : null}
    </div>
  );
}

function EmptyAnalytics({ onAddExpense }: { onAddExpense: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center py-10 text-center">
      <span
        className="grid h-11 w-11 place-items-center rounded-full"
        style={{
          backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
          color: 'var(--token-semantic-colors-text-secondary)',
        }}
      >
        <AppIcon name="pie-chart" size={19} />
      </span>
      <p
        className="mt-3 text-sm font-semibold"
        style={{ color: 'var(--token-semantic-colors-text-primary)' }}
      >
        No expenses to show yet
      </p>
      <p
        className="mt-1 max-w-xs text-xs"
        style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
      >
        Add a trip expense to start tracking your budget and category breakdown.
      </p>
      <Button variant="outline" size="sm" onClick={onAddExpense} className="mt-4">
        Add expense
      </Button>
    </div>
  );
}

export default TripOverviewDashboard;
