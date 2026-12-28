'use client';
import { useRouter } from 'next/navigation';
import { useNotifications } from '@/hooks/useNotifications';
import { useReminders } from '@/hooks/useReminders';
import { reviewNotificationPageSummary } from '@/lib/notificationReview';
import { GlassCard } from '@/design-system/components/GlassCard';
import { Typography } from '@/design-system/components/Typography';
import { Button } from '@/design-system/components/Button';
import { AppIcon } from '@/design-system/components/AppIcon';

export function ActionCenterPreview(){
  const router=useRouter();
  const inbox=useNotifications({page:1,limit:50});
  const reminders=useReminders({page:1,limit:1});
  const summary=reviewNotificationPageSummary(inbox.data);
  const active=reminders.pageInfo?.activeCount;
  return <GlassCard variant="medium" padding="md" className="space-y-3 rounded-2xl">
    <div className="flex items-center justify-between gap-2">
      <div><Typography variant="h3" weight="bold" color="textPrimary">Action center</Typography>
        <Typography variant="caption" color="textSecondary">Review your current inbox and reminders. Opening this panel makes no changes.</Typography></div>
      <AppIcon name="bell" size={20}/>
    </div>
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
      <div><Typography variant="caption" color="textSecondary">Unread notifications</Typography><Typography variant="h3" weight="bold" color="textPrimary">{summary?summary.unread:inbox.isLoading?'Checking…':'Unavailable'}</Typography></div>
      <div><Typography variant="caption" color="textSecondary">Needs review{summary?.hasMore?' (first page)':''}</Typography><Typography variant="h3" weight="bold" color="textPrimary">{summary?summary.reviewableOnPage:inbox.isLoading?'Checking…':'Unavailable'}</Typography></div>
      <div><Typography variant="caption" color="textSecondary">Your active reminders</Typography><Typography variant="h3" weight="bold" color="textPrimary">{active!==undefined?active:reminders.isLoading?'Checking…':'Unavailable'}</Typography></div>
    </div>
    {summary&&<Typography variant="caption" color="textSecondary">{summary.scanned} of {summary.total} notifications checked · {new Date(summary.asOf).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}{inbox.isFetching?' · Refreshing…':''}</Typography>}
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="primary" onClick={()=>router.push('/notifications')}>Open inbox</Button>
      <Button size="sm" variant="outline" onClick={()=>router.push('/reminders')}>Open reminders</Button>
      {(inbox.isError||reminders.isError)&&<Button size="sm" variant="outline" onClick={()=>{void inbox.refetch();void reminders.refetch();}}>Retry checks</Button>}
    </div>
  </GlassCard>;
}
