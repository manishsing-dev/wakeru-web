import { GlassCard } from '@/design-system/components/GlassCard';
import { Skeleton } from '@/design-system/components/Feedback';

/** Same responsive arrangement and card material as the verified feed. */
export function NotificationGridSkeleton() {
  return (
    <div role="status" aria-label="Loading notifications" aria-busy="true" data-testid="notification-grid-skeleton" className="min-w-0">
      <p className="sr-only">Loading notifications…</p>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 pb-1">
        {[0, 1, 2, 3].map(index => (
          <GlassCard key={index} variant="medium" padding="md" className="space-y-3" aria-hidden="true" data-testid="notification-card-placeholder">
            <div className="flex min-w-0 items-start justify-between gap-3">
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <Skeleton width={34} height={34} className="shrink-0" />
                <div className="min-w-0 flex-1 space-y-2">
                  <Skeleton width={index % 2 === 0 ? '72%' : '58%'} height={15} />
                  <Skeleton width="90%" height={11} />
                  <Skeleton width="43%" height={10} />
                </div>
              </div>
              <div className="flex shrink-0 gap-1"><Skeleton width={24} height={24} /><Skeleton width={24} height={24} /></div>
            </div>
          </GlassCard>
        ))}
      </div>
    </div>
  );
}
