import { Card } from '@/design-system/components/Card';
import { GlassCard } from '@/design-system/components/GlassCard';
import { Skeleton } from '@/design-system/components/Feedback';
import { Typography } from '@/design-system/components/Typography';

/** Match the resolved metric and chart grid without suggesting any spend values. */
export function AnalyticsLoadingContent({ timeRange = '3M' }: { timeRange?: string }) {
  return (
    <div role="status" aria-label="Loading spending analytics" aria-busy="true" data-testid="analytics-loading-content" className="min-w-0 space-y-5">
      <p className="sr-only">Loading spending analytics…</p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {[`Total spend · ${timeRange}`, 'Logged expenses', 'Average per expense', 'Median expense', 'Daily average'].map(label => (
          <GlassCard key={label} variant="prominent" padding="md" pattern="card" patternDensity="subtle" data-testid="analytics-kpi-placeholder">
            <div className="flex min-w-0 items-start justify-between gap-2">
              <div className="min-w-0 flex-1 space-y-1">
                <Typography variant="caption" color="textSecondary">{label}</Typography>
                <Skeleton width="76%" height={28} />
              </div>
              <Skeleton width={40} height={40} className="hidden shrink-0 sm:block" />
            </div>
          </GlassCard>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2 2xl:gap-5">
        <Card variant="outlined" padding="md" className="min-w-0 flex flex-col gap-4" data-testid="analytics-chart-placeholder">
          <div className="space-y-1">
            <Typography variant="h3" weight="bold" color="textPrimary">Monthly Spend Trend</Typography>
            <Skeleton width={130} height={12} />
          </div>
          <div aria-hidden="true" className="flex h-56 min-w-0 items-end justify-around gap-3 border-b border-subtle px-2 pb-3">
            {[42, 64, 38, 76].map((height, index) => (
              <div key={index} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2">
                <Skeleton width="min(100%, 32px)" height={`${height}%`} />
                <Skeleton width={28} height={10} />
              </div>
            ))}
          </div>
        </Card>
        <Card variant="outlined" padding="md" className="min-w-0 flex flex-col gap-4" data-testid="analytics-chart-placeholder">
          <div className="space-y-1">
            <Typography variant="h3" weight="bold" color="textPrimary">Category Share</Typography>
            <Skeleton width={164} height={12} />
          </div>
          <div aria-hidden="true" className="flex w-full min-w-0 flex-wrap items-center justify-center gap-5">
            <div className="flex aspect-square w-56 max-w-full shrink-0 items-center justify-center rounded-full border-[18px]" style={{ borderColor: 'var(--token-semantic-colors-skeleton-base)' }}>
              <div className="flex w-full min-w-0 flex-col items-center gap-2 px-5">
                <Skeleton width="76%" height={20} />
                <Skeleton width={40} height={12} />
              </div>
            </div>
            <div className="w-full min-w-0 max-w-[22rem] flex-[1_1_11rem] space-y-1">
              {[0, 1, 2].map(index => (
                <div key={index} className="flex min-h-10 min-w-0 items-center justify-between gap-2 px-2 py-1">
                  <div className="flex min-w-0 flex-1 items-center gap-2"><Skeleton width={10} height={10} className="shrink-0" style={{ borderRadius: '50%' }} /><Skeleton width="65%" height={12} /></div>
                  <Skeleton width={30} height={12} className="shrink-0" />
                </div>
              ))}
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
