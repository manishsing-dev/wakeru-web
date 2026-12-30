import { GlassCard } from '@/design-system/components/GlassCard';
import { Skeleton } from '@/design-system/components/Feedback';
import { Typography } from '@/design-system/components/Typography';
import { NotificationGridSkeleton } from './NotificationGridSkeleton';

export default function NotificationsLoading() {
  return (
    <div className="w-full min-w-0 space-y-4 lg:flex lg:h-[calc(100dvh-7.5rem)] lg:flex-col lg:overflow-hidden">
      <GlassCard variant="medium" padding="md" pattern="header" patternDensity="subtle" className="flex shrink-0 flex-wrap items-center justify-between gap-4 rounded-2xl sm:px-5">
        <div className="space-y-1">
          <Typography variant="h1" weight="bold" color="textPrimary">Notifications</Typography>
          <Typography variant="bodySm" color="textSecondary">Loading notification counts…</Typography>
        </div>
        <Skeleton width={92} height={44} />
      </GlassCard>
      <Skeleton width={88} height={44} className="shrink-0" />
      <div className="min-w-0 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1">
        <NotificationGridSkeleton />
      </div>
    </div>
  );
}
