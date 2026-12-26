'use client';

import React, { useMemo } from 'react';
import { useRouter } from 'next/navigation';
import {
  useGroupComparison,
  useInsightsData,
  useSpendingTrends,
  useTripComparison,
} from '@/hooks/useInsights';
import { useMyTrips } from '@/hooks/useTrips';
import { formatCurrency } from '@/lib/formatters';
import { selectAnalyticsPeriod } from '@/lib/analyticsCurrency';
import { useRegionStore } from '@/stores/region.store';
import { SimpleBarChart } from '@/components/charts/Charts';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { EmptyState, Skeleton } from '@/design-system/components/Feedback';
import { GlassCard } from '@/design-system/components/GlassCard';
import { PageHeroBanner } from '@/design-system/components/PageHeroBanner';
import { Typography } from '@/design-system/components/Typography';

interface InsightsCategory {
  category?: string;
  _id?: string;
  totalAmount?: number;
  total?: number;
  count?: number;
}

interface TrendPoint {
  label?: string;
  month?: string;
  day?: string;
  amount?: number;
  totalAmount?: number;
  totalSpent?: number;
  total?: number;
}

type TopCategoryValue =
  | string
  | { category?: string; total?: number };

function formatCategoryName(raw?: string): string {
  return (raw || 'Other')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function formatTrendLabel(raw: string): string {
  if (/^\d{4}-\d{2}$/.test(raw)) {
    const dt = new Date(`${raw}-01T00:00:00Z`);
    if (!Number.isNaN(dt.getTime())) {
      return dt
        .toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })
        .replace(/\bSept\b/g, 'Sep');
    }
  }
  return raw.replace(/\bSept\b/g, 'Sep').slice(0, 8);
}

function fillContinuousMonthTrends(points: TrendPoint[]): Array<{ label: string; value: number }> {
  const monthKeys = points
    .map((pt) => String(pt.month || pt.label || '').trim())
    .filter((k) => /^\d{4}-\d{2}$/.test(k));

  if (monthKeys.length >= 2 && monthKeys.length === points.length) {
    const valueByKey = new Map<string, number>();
    points.forEach((pt) => {
      const k = String(pt.month || pt.label || '').trim();
      valueByKey.set(
        k,
        Number(pt.totalSpent ?? pt.amount ?? pt.totalAmount ?? pt.total ?? 0),
      );
    });
    const sortedKeys = [...monthKeys].sort();
    const [sy, sm] = sortedKeys[0].split('-').map(Number);
    const [ey, em] = sortedKeys[sortedKeys.length - 1].split('-').map(Number);
    const out: Array<{ label: string; value: number }> = [];
    let y = sy;
    let m = sm;
    let guard = 0;
    while ((y < ey || (y === ey && m <= em)) && guard < 36) {
      const key = `${y}-${String(m).padStart(2, '0')}`;
      out.push({ label: formatTrendLabel(key), value: valueByKey.get(key) ?? 0 });
      m += 1;
      if (m > 12) {
        m = 1;
        y += 1;
      }
      guard += 1;
    }
    return out;
  }

  return points.map((pt) => ({
    label: formatTrendLabel(String(pt.label || pt.month || pt.day || 'Period')),
    value: Number(pt.totalSpent ?? pt.amount ?? pt.totalAmount ?? pt.total ?? 0),
  }));
}

export function InsightsClient({ initialTripId }: { initialTripId?: string }) {
  const router = useRouter();
  const regionCurrency = useRegionStore((s) => s.currency) || 'INR';
  const { data: tripsPages } = useMyTrips();
  const firstTripId = tripsPages?.pages[0]?.trips?.[0]?._id || '';
  const activeTripId = initialTripId || firstTripId;

  const { data: insightsRaw, isLoading: insightsLoading, isError: insightsError } = useInsightsData();
  const { data: trendsRaw, isLoading: trendsLoading } = useSpendingTrends();
  const { data: tripCompRaw } = useTripComparison(activeTripId);
  const { data: groupCompRaw } = useGroupComparison(activeTripId);

  const analytics = (insightsRaw as {
    analytics?: {
      summary?: { totalSpent?: number | null; averagePerDay?: number | null; totalExpenses?: number; baseCurrency?: string | null };
      byCurrency?: unknown;
      categories?: InsightsCategory[];
      monthlySpending?: TrendPoint[];
      dailySpending?: TrendPoint[];
      dayOfWeekPattern?: TrendPoint[];
    };
  } | undefined)?.analytics;

  const period = selectAnalyticsPeriod(insightsError ? null : analytics, 'user');
  const currency = period.currency ?? regionCurrency;
  const quickStats = (insightsRaw as {
    quickStats?: {
      topCategory?: TopCategoryValue;
      savingsRate?: number;
      streakDays?: number;
      spendingChange?: number;
      pendingSettlements?: number;
    };
  } | undefined)?.quickStats;

  const trendPoints = useMemo<TrendPoint[]>(() => {
    const raw = (trendsRaw as {
      data?: { trends?: TrendPoint[]; monthly?: TrendPoint[] };
    } | undefined)?.data;
    const fromTrends = raw?.trends || raw?.monthly || [];
    if (fromTrends.length > 0) return fromTrends;
    return analytics?.monthlySpending || analytics?.dailySpending || [];
  }, [trendsRaw, analytics]);

  const categories = useMemo<InsightsCategory[]>(
    () => analytics?.categories || [],
    [analytics],
  );

  const velocityData = useMemo(
    () => fillContinuousMonthTrends(trendPoints),
    [trendPoints],
  );

  const dayPatternData = useMemo(
    () =>
      (analytics?.dayOfWeekPattern || []).map((pt) => ({
        label: String(pt.day || pt.label || '').slice(0, 3),
        value: Number(pt.amount ?? pt.total ?? pt.totalAmount ?? 0),
      })),
    [analytics],
  );

  const peakDay = useMemo(() => {
    if (dayPatternData.length === 0) return null;
    return dayPatternData.reduce((best, cur) => (cur.value > best.value ? cur : best), dayPatternData[0]);
  }, [dayPatternData]);

  const rankedCategories = useMemo(() => {
    const slice = categories.slice(0, 5);
    const total = slice.reduce((acc, c) => acc + Number(c.totalAmount ?? c.total ?? 0), 0) || 1;
    return slice.map((c) => {
      const value = Number(c.totalAmount ?? c.total ?? 0);
      return {
        label: formatCategoryName(c.category || c._id),
        value,
        percentage: Math.round((value / total) * 100),
      };
    });
  }, [categories]);

  const topCategoryRaw = useMemo(() => {
    const raw = quickStats?.topCategory;
    if (typeof raw === 'string' && raw.trim()) return raw;
    if (raw && typeof raw === 'object' && raw.category) return raw.category;
    return categories[0]?.category || 'General';
  }, [quickStats?.topCategory, categories]);

  const topCategoryLabel = formatCategoryName(topCategoryRaw);
  const topCategoryTotal =
    typeof quickStats?.topCategory === 'object' && quickStats.topCategory
      ? quickStats.topCategory.total
      : undefined;

  const groupComp = useMemo(() => {
    const raw = (groupCompRaw as {
      data?: {
        mySpending?: number;
        averageSpending?: number;
        userShare?: number;
        groupAverage?: number;
      };
    } | undefined)?.data;
    if (!raw) return null;
    const mySpend = raw.mySpending ?? raw.userShare ?? 0;
    const avgSpend = raw.averageSpending ?? raw.groupAverage ?? 0;
    return {
      mySpending: mySpend,
      averageSpending: avgSpend,
      difference: mySpend - avgSpend,
    };
  }, [groupCompRaw]);

  const tripComp = useMemo(() => {
    const raw = (tripCompRaw as {
      data?: {
        currentTrip?: { title?: string; totalSpent?: number; perDay?: number; days?: number };
        comparisons?: Array<{ totalSpent?: number; perDay?: number }>;
        insights?: string[];
        currentTripTotal?: number;
        historicalAverage?: number;
      };
    } | undefined)?.data;
    if (!raw) return null;
    const currentTripTotal = raw.currentTrip?.totalSpent ?? raw.currentTripTotal ?? 0;
    const comparisons = Array.isArray(raw.comparisons) ? raw.comparisons : [];
    const historicalAverage =
      raw.historicalAverage !== undefined
        ? raw.historicalAverage
        : comparisons.length > 0
          ? comparisons.reduce((sum, c) => sum + Number(c.totalSpent ?? 0), 0) / comparisons.length
          : 0;
    return {
      currentTripTotal,
      historicalAverage,
      hasComparisons: comparisons.length > 0 || raw.historicalAverage !== undefined,
      insights: Array.isArray(raw.insights) ? raw.insights : [],
    };
  }, [tripCompRaw]);

  const smartInsights = (() => {
    const list: Array<{ title: string; desc: string; variant: 'info' | 'warning' | 'success' }> = [];
    const change = quickStats?.spendingChange ?? 0;
    if (change > 15) {
      list.push({
        title: 'Spending Acceleration',
        desc: `Monthly outflow is up by ${change}% compared to last period.`,
        variant: 'warning',
      });
    } else if (change < -15) {
      list.push({
        title: 'Optimized Outflow',
        desc: `Spending dropped ${Math.abs(change)}% compared to last period.`,
        variant: 'success',
      });
    }
    if (topCategoryLabel !== 'General') {
      list.push({
        title: 'Dominant Category',
        desc: `Top spend category is "${topCategoryLabel}"${
          topCategoryTotal !== undefined
            ? ` totaling ${formatCurrency(topCategoryTotal, currency)}`
            : ''
        }.`,
        variant: 'info',
      });
    }
    if ((quickStats?.pendingSettlements ?? 0) > 0) {
      list.push({
        title: 'Pending Settlements',
        desc: `${quickStats?.pendingSettlements} unsettled expense claims awaiting resolution.`,
        variant: 'warning',
      });
    }
    if (groupComp && Math.abs(groupComp.difference) > 100) {
      list.push({
        title: 'Group Baseline Variance',
        desc:
          groupComp.difference > 0
            ? `Contributions are ${formatCurrency(Math.abs(groupComp.difference), currency)} above group average.`
            : `Contributions are ${formatCurrency(Math.abs(groupComp.difference), currency)} below group average.`,
        variant: groupComp.difference > 0 ? 'info' : 'success',
      });
    }
    return list;
  })();

  const isLoading = (insightsLoading || trendsLoading) && !insightsRaw && !trendsRaw;

  if (isLoading) {
    return (
      <div className="mx-auto max-w-6xl space-y-4">
        <Skeleton height={120} />
        <Skeleton height={160} />
        <Skeleton height={260} />
      </div>
    );
  }

  // The older comparison and quick-stat endpoints don't provide a currency
  // partition. They cannot be used as a fallback for mixed or unknown analytics.
  if (period.mixed || period.status !== 'ready') {
    return (
      <div className="mx-auto max-w-6xl space-y-6">
        <PageHeroBanner eyebrow="INTELLIGENCE · PRO" title="Spending Insights"
          subtitle="Monetary insights require comparable currencies."
          actions={<Button variant="glass" size="sm" onClick={()=>router.push('/analytics')}>Full Analytics</Button>} />
        <Card variant="outlined" padding="md" className="space-y-3">
          {period.mixed ? <>
            <Typography variant="subtitle" weight="bold">Spend by currency</Typography>
            <p role="status">Combined trends, category rankings and benchmarks are unavailable across currencies.</p>
            <ul className="space-y-1">{period.groups.map(group=><li key={group.currency}>
              {group.currency}: {formatCurrency(group.totalSpent,group.currency)} · {group.totalExpenses} expenses
            </li>)}</ul>
          </> : <p role="status">{period.status==='empty'?'No recorded spending.':'Spending insights unavailable.'}</p>}
        </Card>
      </div>
    );
  }

  const changePct = quickStats?.spendingChange ?? 0;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeroBanner
        eyebrow="INTELLIGENCE · PRO"
        title="Spending Insights"
        subtitle="Behavioral cadence, anomalies, and group benchmarks distinct from raw totals."
        actions={
          <Button
            variant="glass"
            size="sm"
            onClick={() => router.push('/analytics')}
            leftIcon={<AppIcon name="bar-chart-2" size={14} />}
            style={{ borderRadius: 'var(--token-semantic-radii-pill)' }}
          >
            Full Analytics
          </Button>
        }
      />

      {/* Behavioral Summary Bar */}
      <GlassCard variant="prominent" padding="lg">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 tabular-nums">
          <div>
            <Typography variant="caption" color="textSecondary">
              PEAK SPENDING DAY
            </Typography>
            <Typography variant="h2" weight="bold" color="textPrimary" className="mt-1">
              {peakDay && peakDay.value > 0
                ? `${peakDay.label} · ${formatCurrency(peakDay.value, currency)}`
                : 'No peak recorded'}
            </Typography>
          </div>
          <div>
            <Typography variant="caption" color="textSecondary">
              DOMINANT CATEGORY
            </Typography>
            <div className="mt-1.5 flex items-center gap-2">
              <Badge variant="info" size="md">
                {topCategoryLabel}
              </Badge>
              {topCategoryTotal !== undefined && (
                <Typography variant="bodySm" weight="bold" color="textPrimary">
                  {formatCurrency(topCategoryTotal, currency)}
                </Typography>
              )}
            </div>
          </div>
          <div>
            <Typography variant="caption" color="textSecondary">
              MONTHLY VELOCITY VS PRIOR
            </Typography>
            <Typography
              variant="h2"
              weight="bold"
              color={changePct > 15 ? 'danger' : changePct < 0 ? 'success' : 'textPrimary'}
              className="mt-1"
            >
              {changePct > 0 ? `+${changePct}%` : `${changePct}%`}
            </Typography>
          </div>
        </div>
      </GlassCard>

      {/* Actionable Callouts — balanced 3-col grid prevents orphan gap */}
      {smartInsights.length > 0 && (
        <div
          className={`grid grid-cols-1 gap-3 ${
            smartInsights.length === 1
              ? 'md:grid-cols-1'
              : smartInsights.length === 2 || smartInsights.length === 4
                ? 'md:grid-cols-2'
                : 'md:grid-cols-3'
          }`}
        >
          {smartInsights.map((item) => (
            <Card key={item.title} variant="outlined" padding="md" className="space-y-1.5">
              <Badge variant={item.variant} size="sm">
                {item.title}
              </Badge>
              <Typography variant="bodySm" color="textSecondary">
                {item.desc}
              </Typography>
            </Card>
          ))}
        </div>
      )}

      {/* Day-of-Week Habit Chart & Ranked Category Share + Monthly Velocity */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
        <Card variant="outlined" padding="md" className="lg:col-span-7 flex flex-col justify-between space-y-4">
          <div>
            <Typography variant="h3" weight="bold" color="textPrimary">
              Day-of-Week Pattern
            </Typography>
            <Typography variant="caption" color="textSecondary">
              Which weekdays drive your highest trip and personal outflows
            </Typography>
          </div>
          {dayPatternData.length === 0 ? (
            <EmptyState
              icon="bar-chart-2"
              title="No Day-of-Week Data"
              description="Log dated expenses across the week to uncover spend habits."
            />
          ) : (
            <SimpleBarChart data={dayPatternData} height={220} showValues />
          )}
        </Card>

        <Card variant="outlined" padding="md" className="lg:col-span-5 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div>
              <Typography variant="h3" weight="bold" color="textPrimary">
                Category Drivers
              </Typography>
              <Typography variant="caption" color="textSecondary">
                Top categories ranked by share
              </Typography>
            </div>
            {rankedCategories.length === 0 ? (
              <Typography variant="caption" color="textSecondary">
                No category breakdown yet.
              </Typography>
            ) : (
              <div className="space-y-2.5">
                {rankedCategories.map((cat) => (
                  <div key={cat.label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs tabular-nums">
                      <span className="font-semibold" style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                        {cat.label}
                      </span>
                      <span style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                        {formatCurrency(cat.value, currency)} ({cat.percentage}%)
                      </span>
                    </div>
                    <div
                      className="h-1.5 overflow-hidden rounded-full"
                      style={{ backgroundColor: 'var(--token-semantic-colors-surface-muted)' }}
                    >
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${cat.percentage}%`,
                          backgroundColor: 'var(--token-semantic-colors-interaction-primary-default)',
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {velocityData.length > 0 && (
            <div className="border-t pt-3 space-y-2" style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}>
              <Typography variant="caption" weight="semibold" color="textSecondary">
                MONTHLY PACE
              </Typography>
              <SimpleBarChart data={velocityData} height={110} showValues />
            </div>
          )}
        </Card>
      </div>

      {/* Group & Trip Benchmarks */}
      {(groupComp || tripComp) && (
        <div
          className={`grid grid-cols-1 gap-4 tabular-nums ${
            groupComp && tripComp ? 'sm:grid-cols-2' : 'sm:grid-cols-1'
          }`}
        >
          {groupComp && (
            <Card variant="outlined" padding="md" className="space-y-2">
              <Typography variant="h3" weight="bold" color="textPrimary">
                Group Comparison
              </Typography>
              <Typography variant="body" color="textSecondary">
                Your Share:{' '}
                <strong className="text-text-primary">
                  {formatCurrency(groupComp.mySpending, currency)}
                </strong>{' '}
                · Group Average:{' '}
                <strong className="text-text-primary">
                  {formatCurrency(groupComp.averageSpending, currency)}
                </strong>
              </Typography>
            </Card>
          )}
          {tripComp && (
            <Card variant="outlined" padding="md" className="space-y-2">
              <Typography variant="h3" weight="bold" color="textPrimary">
                Trip Historical Benchmark
              </Typography>
              <Typography variant="body" color="textSecondary">
                Current Trip:{' '}
                <strong className="text-text-primary">
                  {formatCurrency(tripComp.currentTripTotal, currency)}
                </strong>{' '}
                · Average:{' '}
                <strong className="text-text-primary">
                  {tripComp.hasComparisons
                    ? formatCurrency(tripComp.historicalAverage, currency)
                    : 'No prior trips'}
                </strong>
              </Typography>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
