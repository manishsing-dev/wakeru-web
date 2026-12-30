'use client';
import { useRouter } from 'next/navigation';
import { useNotifications } from '@/hooks/useNotifications';
import { useReminders } from '@/hooks/useReminders';
import { reviewNotificationPageSummary } from '@/lib/notificationReview';
import { GlassCard } from '@/design-system/components/GlassCard';
import { Typography } from '@/design-system/components/Typography';
import { Button } from '@/design-system/components/Button';
import { AppIcon } from '@/design-system/components/AppIcon';

export function ActionCenterPreview() {
  const router = useRouter();
  const inbox = useNotifications({ page: 1, limit: 50 });
  const reminders = useReminders({ page: 1, limit: 1 });
  const summary = reviewNotificationPageSummary(inbox.data);
  const active = reminders.pageInfo?.activeCount;
  const metrics = [
    { label: 'Unread notifications', value: summary ? summary.unread : inbox.isLoading ? 'Checking…' : 'Unavailable' },
    { label: `Needs review${summary?.hasMore ? ' (first page)' : ''}`, value: summary ? summary.reviewableOnPage : inbox.isLoading ? 'Checking…' : 'Unavailable' },
    { label: 'Your active reminders', value: active !== undefined ? active : reminders.isLoading ? 'Checking…' : 'Unavailable' },
  ];

  return (
    <GlassCard variant="medium" padding="sm" className="space-y-2.5" aria-label="Action center" data-testid="dashboard-action-center">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-default bg-surface-sunken text-primary">
            <AppIcon name="bell" size={16} />
          </span>
          <div className="min-w-0">
            <Typography variant="subtitle" weight="bold" color="textPrimary">Action center</Typography>
            <Typography variant="caption" color="textSecondary">Review your current inbox and reminders. Opening this panel makes no changes.</Typography>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" variant="primary" onClick={() => router.push('/notifications')}>Open inbox</Button>
          <Button size="sm" variant="outline" onClick={() => router.push('/reminders')}>Open reminders</Button>
          {(inbox.isError || reminders.isError) && <Button size="sm" variant="outline" onClick={() => { void inbox.refetch(); void reminders.refetch(); }}>Retry checks</Button>}
        </div>
      </div>
      <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
        {metrics.map(metric => (
          <div key={metric.label} className="min-w-0 rounded-lg border border-default bg-surface-sunken p-2 sm:px-3" data-testid="dashboard-status-tile">
            <Typography variant="caption" color="textSecondary" className="block [overflow-wrap:anywhere]">{metric.label}</Typography>
            <p className="mt-1 font-bold tabular-nums text-primary [overflow-wrap:anywhere]" style={{ fontSize: typeof metric.value === 'number' ? 'var(--token-primitive-font-size-xl)' : 'var(--token-primitive-font-size-sm)' }}>{metric.value}</p>
          </div>
        ))}
      </div>
      {summary && (
        <Typography variant="caption" color="textSecondary">
          {summary.scanned} of {summary.total} notifications checked · {new Date(summary.asOf).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}{inbox.isFetching ? ' · Refreshing…' : ''}
        </Typography>
      )}
    </GlassCard>
  );
}
