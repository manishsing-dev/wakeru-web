'use client';

import React, { useMemo, useState } from 'react';
import { useUserAnalytics, useYearlySummary } from '@/hooks/useAnalytics';
import { formatCurrency } from '@/lib/formatters';
import { finiteAmount, selectAnalyticsPeriod } from '@/lib/analyticsCurrency';
import { SimpleBarChart, SimpleDonut } from '@/components/charts/Charts';
import { AppIcon, type AppIconName } from '@/design-system/components/AppIcon';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { EmptyState, RetryErrorState } from '@/design-system/components/Feedback';
import { AnalyticsLoadingContent } from './AnalyticsLoadingContent';
import { GlassCard } from '@/design-system/components/GlassCard';
import { PageHeroBanner } from '@/design-system/components/PageHeroBanner';
import { SegmentedTabs } from '@/design-system/components/SegmentedControl';
import { Typography } from '@/design-system/components/Typography';

type TimeRange = '1M' | '3M' | '6M' | '1Y' | 'ALL';

const RANGE_TABS: Array<{ key: TimeRange; label: string }> = [
  { key: '1M', label: '1M' },
  { key: '3M', label: '3M' },
  { key: '6M', label: '6M' },
  { key: '1Y', label: '1Y' },
  { key: 'ALL', label: 'ALL' },
];

interface CategoryMetric {
  category?: string;
  _id?: string;
  emoji?: string;
  totalAmount?: number;
  count?: number;
  percentage?: number;
  averagePerExpense?: number;
}

interface MonthMetric {
  month?: string | number;
  monthName?: string;
  label?: string;
  totalAmount?: number;
}

interface TripMetric {
  tripId?: string;
  title?: string;
  tripTitle?: string;
  totalAmount?: number;
  percentage?: number;
  count?: number;
}

interface ExpenseMetric {
  title?: string;
  amountBase?: number;
  amountLocal?: number;
  currency?: string;
  date?: string;
  paidByName?: string;
  category?: string;
}

interface AnalyticsData {
  summary?: {
    totalSpent?: number | null;
    totalExpenses?: number;
    averagePerExpense?: number | null;
    averagePerDay?: number | null;
    medianExpense?: number | null;
    baseCurrency?: string | null;
  };
  categories?: CategoryMetric[];
  monthlySpending?: MonthMetric[];
  tripBreakdown?: TripMetric[];
  highestExpense?: ExpenseMetric;
  lowestExpense?: ExpenseMetric;
}

interface YearlyData {
  totalSpent?: number | null;
  totalExpenses?: number;
  averagePerMonth?: number | null;
  currency?: string | null;
  categories?: CategoryMetric[];
  monthlyBreakdown?: MonthMetric[];
}

function formatMonthLabel(month: MonthMetric): string {
  if (month.monthName || month.label) {
    return String(month.monthName || month.label).replace(/\bSept\b/g, 'Sep');
  }
  if (typeof month.month === 'string' && /^\d{4}-\d{2}$/.test(month.month)) {
    const date = new Date(`${month.month}-01T00:00:00Z`);
    return date
      .toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })
      .replace(/\bSept\b/g, 'Sep');
  }
  if (typeof month.month === 'number' && month.month >= 1 && month.month <= 12) {
    return new Date(Date.UTC(2000, month.month - 1, 1))
      .toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })
      .replace(/\bSept\b/g, 'Sep');
  }
  return String(month.month || 'Month');
}

/**
 * Inserts missing intermediate months with `totalAmount: 0` when series items
 * carry `YYYY-MM` keys so gaps (e.g., Nov between Oct and Dec) render explicitly.
 */
function fillMissingMonths(series: MonthMetric[]): MonthMetric[] {
  const keyed = series.filter(
    (m): m is MonthMetric & { month: string } =>
      typeof m.month === 'string' && /^\d{4}-\d{2}$/.test(m.month),
  );
  if (keyed.length < 2 || keyed.length !== series.length) return series;

  const sorted = [...keyed].sort((a, b) => a.month.localeCompare(b.month));
  const valueByKey = new Map<string, MonthMetric>(
    sorted.map((item) => [item.month, item]),
  );

  const [startYear, startMonth] = sorted[0].month.split('-').map(Number);
  const [endYear, endMonth] = sorted[sorted.length - 1].month.split('-').map(Number);

  const result: MonthMetric[] = [];
  let y = startYear;
  let m = startMonth;
  let guard = 0;
  while ((y < endYear || (y === endYear && m <= endMonth)) && guard < 36) {
    const key = `${y}-${String(m).padStart(2, '0')}`;
    result.push(valueByKey.get(key) ?? { month: key, totalAmount: 0 });
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    guard += 1;
  }
  return result;
}

function formatCategoryLabel(category?: string): string {
  return (category || 'Other')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function computeStartDateIso(range: TimeRange, anchorTimestamp: number): string {
  if (range === 'ALL') return '';
  const now = new Date(anchorTimestamp);
  switch (range) {
    case '1M':
      return new Date(now.getFullYear(), now.getMonth() - 1, 1).toISOString();
    case '3M':
      return new Date(now.getFullYear(), now.getMonth() - 3, 1).toISOString();
    case '6M':
      return new Date(now.getFullYear(), now.getMonth() - 6, 1).toISOString();
    case '1Y':
      return new Date(now.getFullYear() - 1, now.getMonth(), 1).toISOString();
  }
}

export function AnalyticsClient() {
  const [preferredCurrency, setPreferredCurrency] = useState<string>();
  const [anchorTimestamp] = useState(() => Date.now());
  const [selectedYear, setSelectedYear] = useState(
    () => new Date(anchorTimestamp).getFullYear(),
  );
  const [timeRange, setTimeRange] = useState<TimeRange>('3M');

  const startDate = useMemo(
    () => computeStartDateIso(timeRange, anchorTimestamp),
    [timeRange, anchorTimestamp],
  );

  const {
    data: analyticsRaw,
    isLoading: analyticsLoading,
    isError: analyticsError,
    isFetching: analyticsFetching,
    dataUpdatedAt: analyticsUpdatedAt,
    isPlaceholderData: analyticsPlaceholder,
    refetch: refetchAnalytics,
  } = useUserAnalytics({
    groupBy: 'month',
    ...(startDate ? { startDate } : {}),
  });
  const {
    data: yearlyRaw,
    isLoading: yearlyLoading,
    isError: yearlyError,
    isFetching: yearlyFetching,
    dataUpdatedAt: yearlyUpdatedAt,
    isPlaceholderData: yearlyPlaceholder,
    refetch: refetchYearly,
  } = useYearlySummary(selectedYear);

  const analytics = analyticsRaw as
    | (AnalyticsData & { data?: AnalyticsData })
    | undefined;
  const analyticsData = analytics?.data ?? analytics;

  const yearly = yearlyRaw as
    | (YearlyData & { data?: YearlyData })
    | undefined;
  const yearlyData = yearly?.data ?? yearly;

  const currentYear = new Date(anchorTimestamp).getFullYear();
  const isYearView = timeRange === '1Y';
  const period = isYearView
    ? selectAnalyticsPeriod(yearlyData, 'yearly', preferredCurrency)
    : selectAnalyticsPeriod(analyticsData, 'user', preferredCurrency);
  const selectedAnalytics = isYearView ? null : period.selected as AnalyticsData | null;
  const selectedYearly = isYearView ? period.selected as YearlyData | null : null;
  const summary = selectedAnalytics?.summary;
  const currency = period.currency;
  const categories: CategoryMetric[] = currency ? (isYearView ? selectedYearly?.categories : selectedAnalytics?.categories) ?? [] : [];
  const monthlySpending: MonthMetric[] = currency ? (isYearView ? selectedYearly?.monthlyBreakdown : selectedAnalytics?.monthlySpending) ?? [] : [];
  const tripBreakdown: TripMetric[] = currency ? selectedAnalytics?.tripBreakdown ?? [] : [];
  const highestExpense = currency ? selectedAnalytics?.highestExpense : undefined;
  const lowestExpense = currency ? selectedAnalytics?.lowestExpense : undefined;

  const totalSpent = finiteAmount(isYearView ? selectedYearly?.totalSpent : summary?.totalSpent);
  const totalCount = period.totalExpenses;
  const avgPerExpense = finiteAmount(summary?.averagePerExpense) ??
    (totalSpent !== null && totalCount !== null ? (totalCount > 0 ? totalSpent / totalCount : 0) : null);
  const daysInYear =
    new Date(selectedYear, 1, 29).getDate() === 29 ? 366 : 365;
  const avgPerDay = isYearView ? (totalSpent === null ? null : totalSpent / daysInYear) : finiteAmount(summary?.averagePerDay);
  const money = (amount: number | null) => amount === null ? 'Unavailable' :
    currency ? formatCurrency(amount, currency) :
    period.status === 'empty' && amount === 0 ? '0 (no recorded spend)' : 'Unavailable';

  const metrics: Array<{ label: string; value: string; icon: AppIconName }> = [
    {
      label: `Total spend · ${timeRange}`,
      value: money(totalSpent),
      icon: 'wallet',
    },
    {
      label: 'Logged expenses',
      value: totalCount?.toLocaleString() ?? 'Unavailable',
      icon: 'receipt',
    },
    {
      label: 'Average per expense',
      value: money(avgPerExpense),
      icon: 'bar-chart-2',
    },
    {
      label: 'Median expense',
      value:
        isYearView ? '—' : money(finiteAmount(summary?.medianExpense)),
      icon: 'activity',
    },
    {
      label: 'Daily average',
      value: money(avgPerDay),
      icon: 'calendar',
    },
  ];

  const barData = fillMissingMonths(monthlySpending).map(m => ({
    label: formatMonthLabel(m),
    value: Number(m.totalAmount || 0),
  }));

  const donutData = (() => {
    const palette = [
      'var(--token-semantic-colors-interaction-primary-default)',
      'var(--token-semantic-colors-feedback-success)',
      'var(--token-semantic-colors-feedback-warning)',
      'var(--token-semantic-colors-feedback-danger)',
      'var(--token-semantic-colors-text-secondary)',
      'var(--token-semantic-colors-border-strong)',
    ];
    const slice = categories.slice(0, 6);
    const sum = slice.reduce((acc, c) => acc + Number(c.totalAmount || 0), 0) || 1;
    return slice.map((c, idx) => {
      const value = Number(c.totalAmount || 0);
      return {
        label: `${c.emoji ? `${c.emoji} ` : ''}${formatCategoryLabel(c.category || c._id)}`,
        value,
        color: palette[idx % palette.length],
        percentage: c.percentage ?? (value / sum) * 100,
      };
    });
  })();

  const pageLoading = isYearView ? yearlyLoading : analyticsLoading;
  const hasCached = isYearView ? Boolean(yearlyRaw) : Boolean(analyticsRaw);

  const selectedError = isYearView ? yearlyError : analyticsError;
  const selectedFetching = isYearView ? yearlyFetching : analyticsFetching;
  const selectedUpdatedAt = isYearView ? yearlyUpdatedAt : analyticsUpdatedAt;
  const selectedPlaceholder = isYearView ? yearlyPlaceholder : analyticsPlaceholder;
  // React Query retains data only for this exact account/region/period key.
  // A failed refresh may retain its already-verified result, never another period.
  const showLastLoaded = selectedError && hasCached && selectedUpdatedAt > 0 && !selectedPlaceholder && period.status !== 'unavailable';
  const retrySelected = () => { void (isYearView ? refetchYearly() : refetchAnalytics()); };

  return (
    <div className="w-full space-y-5">
      <PageHeroBanner
        eyebrow="SPEND ANALYTICS"
        title="Spending Analytics"
        subtitle="Analyze category distribution, monthly spend velocity, and trip comparisons."
        actions={
          <>
            {[currentYear - 1, currentYear].map((year) => (
              <Button
                key={year}
                variant={year === selectedYear ? 'primary' : 'glass'}
                size="sm"
                onClick={() => setSelectedYear(year)}
                style={{ borderRadius: 'var(--token-semantic-radii-pill)' }}
              >
                {year}
              </Button>
            ))}
            <Button
              variant="glass"
              size="sm"
              onClick={() => {
                void refetchAnalytics();
                void refetchYearly();
              }}
              leftIcon={<AppIcon name="refresh-cw" size={14} />}
              style={{ borderRadius: 'var(--token-semantic-radii-pill)' }}
            >
              Refresh
            </Button>
          </>
        }
      />

      <SegmentedTabs<TimeRange>
        tabs={RANGE_TABS}
        activeKey={timeRange}
        onChange={setTimeRange}
      />

      {pageLoading && !hasCached ? (
        <AnalyticsLoadingContent timeRange={timeRange} />
      ) : selectedError && !showLastLoaded ? (
        <RetryErrorState
          title="Unable to load spending analytics"
          message="Spending totals for the selected period are unavailable. No other period is substituted."
          retryLabel="Retry analytics"
          isRetrying={selectedFetching}
          onRetry={retrySelected}
        />
      ) : (<>
      {showLastLoaded && (
        <Card variant="outlined" padding="md" role="status" className="flex min-w-0 flex-wrap items-center justify-between gap-3">
          <Typography variant="bodySm" color="textSecondary">Refresh failed. Showing last loaded figures for the selected period, not current totals.</Typography>
          <Button variant="outline" size="sm" loading={selectedFetching} onClick={retrySelected}>Retry analytics</Button>
        </Card>
      )}
      {period.mixed && (
        <Card variant="outlined" padding="md" className="space-y-3">
          <Typography variant="subtitle" weight="bold">Spend by currency</Typography>
          <Typography variant="caption" color="textSecondary">Currencies cannot be added without exchange rates. Select a currency to view its own totals and charts.</Typography>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Analytics currency">
            {period.groups.map(group => (
              <Button key={group.currency} type="button" variant={currency===group.currency?'primary':'outline'}
                aria-pressed={currency===group.currency} onClick={()=>setPreferredCurrency(group.currency)}>
                {group.currency}: {formatCurrency(group.totalSpent,group.currency)}
              </Button>
            ))}
          </div>
        </Card>
      )}
      {period.status==='unavailable' && <p role="status">Spending totals for the selected period are unavailable. No other period is substituted.</p>}

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {metrics.map((metric) => (
          <GlassCard
            key={metric.label}
            variant="prominent"
            padding="md"
            pattern="card"
            patternDensity="subtle"
          >
            <div className="flex min-w-0 items-start justify-between gap-2">
              <div className="min-w-0">
                <Typography variant="caption" color="textSecondary">
                  {metric.label}
                </Typography>
                <Typography
                  variant="h2"
                  weight="bold"
                  color="textPrimary"
                  className="mt-1 break-words tabular-nums"
                  style={{ fontSize: 'clamp(var(--token-primitive-font-size-base), 4.8vw, var(--token-primitive-font-size-2xl))' }}
                >
                  {metric.value}
                </Typography>
              </div>
              <span
                aria-hidden="true"
                className="hidden shrink-0 items-center justify-center rounded-xl sm:inline-flex"
                style={{
                  width: 'var(--token-semantic-sizes-control-md)',
                  height: 'var(--token-semantic-sizes-control-md)',
                  backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
                  color: 'var(--token-semantic-colors-interaction-primary-default)',
                }}
              >
                <AppIcon name={metric.icon} size={16} />
              </span>
            </div>
          </GlassCard>
        ))}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2 2xl:gap-5">
        <Card variant="outlined" padding="md" className="min-w-0 flex flex-col gap-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <Typography variant="h3" weight="bold" color="textPrimary">
                Monthly Spend Trend
              </Typography>
              <Typography variant="caption" color="textSecondary">
                {isYearView ? `Calendar year ${selectedYear}` : `Selected period · ${timeRange}`}
              </Typography>
            </div>
            <AppIcon
              name="trending-up"
              size={18}
              color="var(--token-semantic-colors-interaction-primary-default)"
            />
          </div>
          {barData.length === 0 ? (
            <EmptyState
              icon="bar-chart-2"
              title="No Monthly Data"
              description={period.status==='unavailable'?'Monthly spending is unavailable for this period.':'Add expenses in this timeframe to visualize monthly velocity.'}
            />
          ) : (
            <div className="flex min-w-0 flex-1 items-center">
              <SimpleBarChart data={barData} height={224} showValues caption="Monthly spend trend" />
            </div>
          )}
        </Card>

        <Card variant="outlined" padding="md" className="min-w-0 flex flex-col gap-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <Typography variant="h3" weight="bold" color="textPrimary">
                Category Share
              </Typography>
              <Typography variant="caption" color="textSecondary">
                How this period’s spending is distributed
              </Typography>
            </div>
            <AppIcon
              name="pie-chart"
              size={18}
              color="var(--token-semantic-colors-interaction-primary-default)"
            />
          </div>
          {donutData.length === 0 ? (
            <EmptyState
              icon="pie-chart"
              title="No Category Breakdown"
              description={period.status==='unavailable'?'Category spending is unavailable for this period.':'Category proportions appear once expenses are categorized.'}
            />
          ) : (
            <div className="flex min-w-0 flex-1 items-center justify-center">
              <SimpleDonut
                data={donutData}
                totalLabel="Total"
                totalValue={money(totalSpent)}
                size={224}
                balanced
                showLegend
              />
            </div>
          )}
        </Card>
      </div>

      {/* Trip Spend Breakdown */}
      {tripBreakdown.length > 0 && (
        <Card variant="outlined" padding="md" className="space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <Typography variant="h3" weight="bold" color="textPrimary">
                Spend by Trip
              </Typography>
              <Typography variant="caption" color="textSecondary">
                Compare the trips contributing to your total
              </Typography>
            </div>
            <AppIcon
              name="plane"
              size={18}
              color="var(--token-semantic-colors-interaction-primary-default)"
            />
          </div>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,18rem),1fr))] gap-3">
            {tripBreakdown.map((t, idx) => (
              <article
                key={t.tripId || idx}
                className="min-w-0 space-y-3 border p-3"
                style={{
                  borderRadius: 'var(--token-semantic-radii-control)',
                  borderColor: 'var(--token-semantic-colors-border-subtle)',
                  backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                }}
              >
                <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <Typography variant="body" weight="semibold" color="textPrimary" className="min-w-0 break-words">
                    {t.tripTitle || t.title || 'Trip'}
                  </Typography>
                  <Typography variant="body" weight="bold" color="textPrimary" className="min-w-0 break-words tabular-nums">
                    {money(finiteAmount(t.totalAmount))}
                  </Typography>
                </div>
                <div className="min-w-0">
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <Typography variant="caption" color="textSecondary">
                      {t.count ?? 0} {(t.count ?? 0) === 1 ? 'expense' : 'expenses'}
                    </Typography>
                    {t.percentage !== undefined ? (
                      <Typography variant="caption" color="textSecondary">
                        {t.percentage.toFixed(1)}% of total
                      </Typography>
                    ) : null}
                  </div>
                  <div
                    className="mt-2 h-1.5 overflow-hidden rounded-full"
                    style={{ backgroundColor: 'var(--token-semantic-colors-border-subtle)' }}
                    aria-hidden="true"
                  >
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.min(100, Math.max(0, t.percentage ?? ((t.totalAmount || 0) / (totalSpent || 1)) * 100))}%`,
                        backgroundColor: 'var(--token-semantic-colors-interaction-primary-default)',
                      }}
                    />
                  </div>
                </div>
                </article>
            ))}
          </div>
        </Card>
      )}

      {highestExpense || lowestExpense ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {[
            { label: 'Largest expense', expense: highestExpense, icon: 'trending-up' as const },
            { label: 'Smallest expense', expense: lowestExpense, icon: 'trending-down' as const },
          ].map(({ label, expense, icon }) =>
            expense ? (
              <Card key={label} variant="outlined" padding="md">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Typography variant="caption" color="textSecondary">
                      {label}
                    </Typography>
                    <Typography variant="h3" weight="bold" color="textPrimary" className="mt-1" truncate>
                      {expense.title || 'Expense'}
                    </Typography>
                    <Typography variant="caption" color="textSecondary">
                      {[expense.category ? formatCategoryLabel(expense.category) : null, expense.paidByName]
                        .filter(Boolean)
                        .join(' · ')}
                    </Typography>
                  </div>
                  <div className="shrink-0 text-right">
                    <AppIcon
                      name={icon}
                      size={16}
                      color="var(--token-semantic-colors-interaction-primary-default)"
                    />
                    <Typography variant="body" weight="bold" color="textPrimary" className="mt-1 tabular-nums">
                      {money(finiteAmount(expense.amountBase))}
                    </Typography>
                  </div>
                </div>
              </Card>
            ) : null,
          )}
        </div>
      ) : null}
      </>)}
    </div>
  );
}
