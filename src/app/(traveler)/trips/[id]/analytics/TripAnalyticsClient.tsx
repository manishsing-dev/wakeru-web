'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { SimpleBarChart, SimpleDonut } from '@/components/charts/Charts';
import { useTripAnalytics } from '@/hooks/useExpenses';
import { useTrip } from '@/hooks/useTrips';
import { formatPublicAnalyticsAmount, sourceCurrencySummary } from '@/lib/publicTripAnalytics';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { EmptyState, RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
import { GlassCard } from '@/design-system/components/GlassCard';
import { Typography } from '@/design-system/components/Typography';

const PALETTE = [
  'var(--token-domain-colors-expense-category-food)',
  'var(--token-domain-colors-expense-category-stay)',
  'var(--token-domain-colors-expense-category-transport)',
  'var(--token-domain-colors-expense-category-activity)',
  'var(--token-domain-colors-expense-category-shopping)',
  'var(--token-domain-colors-expense-category-other)',
];

export function TripAnalyticsClient({ tripId }: { tripId: string }) {
  const router = useRouter();
  const { data: trip, isError: tripError, refetch: refetchTrip } = useTrip(tripId);
  const reportQuery = useTripAnalytics(tripId);
  const report = reportQuery.data;
  const currencyDiffers = !!report && !tripError && typeof trip?.baseCurrency === 'string' &&
    trip.baseCurrency !== report.baseCurrency;
  const loading = reportQuery.isPending || reportQuery.isFetching;
  const current = !loading && !reportQuery.isError && !currencyDiffers ? report : undefined;
  const formatAmount = (value: number) => current ? formatPublicAnalyticsAmount(value,current) : 'Unavailable';

  const retry = () => {
    void refetchTrip();
    void reportQuery.refetch();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => router.push(`/trips/${tripId}`)}
            leftIcon={<AppIcon name="arrow-left" size={16} />}>Back to Trip</Button>
          <div>
            <Typography variant="h1" weight="bold" color="textPrimary">Trip Analytics</Typography>
            <Typography variant="caption" color="textSecondary">
              {current && !tripError && (trip?._id === tripId || trip?.id === tripId) ? trip.title : 'Shared trip expense analytics'}
            </Typography>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={retry} isLoading={reportQuery.isFetching}
            leftIcon={<AppIcon name="refresh-cw" size={15} />}>Refresh</Button>
          <Button variant="outline" size="sm" onClick={() => router.push(`/trips/${tripId}/insights`)}
            leftIcon={<AppIcon name="sparkles" size={15} />}>AI Insights</Button>
        </div>
      </div>

      {loading ? (
        <div className="space-y-4" role="status">
          <Typography variant="caption" color="textSecondary">Loading current shared expense analytics…</Typography>
          <Skeleton height={120} />
          <Skeleton height={240} />
        </div>
      ) : !current ? (
        <RetryErrorState title="Public trip analytics unavailable"
          message={currencyDiffers ? 'The report currency differs from the current trip. Refresh before relying on these amounts.' :
            'The shared expense report could not be verified. No previous or guessed amounts are shown.'}
          onRetry={retry} />
      ) : (
        <div className="space-y-5" role="region" aria-label="Verified shared expense analytics">
          <GlassCard padding="md">
            <Typography variant="caption" color="textSecondary">
              Active shared expense rows only; private-vault and archived expenses are excluded.
              Recorded spend is not approved-correction net or a payment balance. Base currency: {current.baseCurrency}.
            </Typography>
          </GlassCard>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <GlassCard padding="lg">
              <Typography variant="caption" color="textTertiary">TOTAL SHARED EXPENSES</Typography>
              <Typography variant="display" weight="bold" color="primary">{formatAmount(current.totalSpent)}</Typography>
              <Typography variant="caption" color="textSecondary">{current.totalExpenses} public expense {current.totalExpenses === 1 ? 'row' : 'rows'}</Typography>
            </GlassCard>
            <GlassCard padding="lg">
              <Typography variant="caption" color="textTertiary">AVG PER RECORDED DAY</Typography>
              <Typography variant="h2" weight="bold" color="textPrimary">
                {current.days.length > 0 ? formatAmount(current.totalSpent/current.days.length) : 'Unavailable'}
              </Typography>
            </GlassCard>
            <GlassCard padding="lg">
              <Typography variant="caption" color="textTertiary">AVG PER SHARED EXPENSE</Typography>
              <Typography variant="h2" weight="bold" color="textPrimary">{formatAmount(current.avgExpense)}</Typography>
              <Typography variant="caption" color="textSecondary">Traveler average not available from this report.</Typography>
            </GlassCard>
            <GlassCard padding="lg" className="space-y-1">
              <Typography variant="caption" color="textTertiary">SETTLEMENT PROGRESS</Typography>
              <Typography variant="h2" weight="bold" color="textPrimary">Unavailable</Typography>
              <Button variant="ghost" size="sm" onClick={() => router.push(`/settlements/${tripId}`)}>Open Settle Up</Button>
            </GlassCard>
          </div>

          {current.totalExpenses > 0 ? (
            <GlassCard padding="md" className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm">
                <AppIcon name="trending-up" size={16} color="var(--token-semantic-colors-interaction-primary-default)" />
                <span style={{ color:'var(--token-semantic-colors-text-secondary)' }}>Highest single shared expense:</span>
              </div>
              <Badge variant="secondary" label={formatAmount(current.maxExpense)} />
            </GlassCard>
          ) : null}

          {current.totalExpenses === 0 ? (
            <EmptyState icon="pie-chart" title="No shared expense rows in this report"
              description="The verified shared expense total is zero. Private expenses are not part of this report."
              actionLabel="Add Expense" onAction={() => router.push(`/trips/${tripId}/expenses/add`)} />
          ) : (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <GlassCard padding="lg" className="space-y-4">
                <Typography variant="subtitle" weight="bold" color="textPrimary">Category Share ({current.baseCurrency})</Typography>
                <SimpleDonut data={current.categories.map((c,idx)=>({
                  label:c.key,value:c.totalBase,percentage:current.totalSpent>0?c.totalBase/current.totalSpent*100:0,
                  color:PALETTE[idx%PALETTE.length],
                }))} totalValue={formatAmount(current.totalSpent)} totalLabel="Shared total"
                  caption={`Shared expense category share (${current.baseCurrency})`} formatValue={formatAmount} />
              </GlassCard>
              <GlassCard padding="lg" className="space-y-4">
                <Typography variant="subtitle" weight="bold" color="textPrimary">Category Comparison ({current.baseCurrency})</Typography>
                <SimpleBarChart data={current.categories.map((c,idx)=>({label:c.key,value:c.totalBase,color:PALETTE[idx%PALETTE.length]}))}
                  height={200} maxValue={Math.max(...current.categories.map(c=>c.totalBase))}
                  caption={`Shared category spend (${current.baseCurrency})`} formatValue={formatAmount} />
                <ul aria-label="Original currencies by category" className="space-y-2">
                  {current.categories.map(c=>(
                    <li key={c.key} className="text-xs">
                      <strong>{c.key}</strong>: {formatAmount(c.totalBase)} base · Original amounts: {sourceCurrencySummary(c)}
                    </li>
                  ))}
                </ul>
              </GlassCard>
              <GlassCard padding="lg" className="space-y-4 lg:col-span-2">
                <Typography variant="subtitle" weight="bold" color="textPrimary">Daily Spend Trend ({current.baseCurrency})</Typography>
                <SimpleBarChart data={current.days.map(day=>({label:day.key,value:day.totalBase}))} height={180}
                  maxValue={Math.max(...current.days.map(day=>day.totalBase))}
                  caption={`Shared daily spend (${current.baseCurrency})`} formatValue={formatAmount} />
                <details>
                  <summary className="cursor-pointer text-xs font-semibold">Original currencies by day (not added together)</summary>
                  <ul aria-label="Original currencies by day" className="mt-2 space-y-1">
                    {current.days.map(day=><li key={day.key} className="text-xs">{day.key}: {sourceCurrencySummary(day)}</li>)}
                  </ul>
                </details>
              </GlassCard>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
