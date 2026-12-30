import { Card } from '@/design-system/components/Card';
import { Skeleton, SkeletonList } from '@/design-system/components/Feedback';
import { Typography } from '@/design-system/components/Typography';
import { WorkspaceHeaderPattern } from '@/design-system/components/WorkspaceHeaderPattern';

export default function FriendsLoading() {
  return (
    <div role="status" aria-busy="true" aria-label="Loading friends and companions" className="workspace-page space-y-4">
      <header data-workspace-pattern-header="" className="card-solid relative isolate flex flex-wrap items-center justify-between gap-3 overflow-hidden rounded-[var(--token-semantic-radii-card)] p-4 sm:p-5">
        <WorkspaceHeaderPattern />
        <div className="min-w-0"><Typography variant="h2" weight="bold" color="textPrimary">Friends &amp; Companions</Typography><Typography variant="caption" color="textSecondary">Loading your travel circle…</Typography></div>
        <Skeleton width={128} height={40} />
      </header>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {['Companions', 'Pending Requests', 'Trip Invites', 'Net Balance'].map(label => (
          <Card key={label} variant="outlined" padding="sm" className="space-y-2">
            <Typography variant="caption" color="textSecondary">{label}</Typography>
            <Skeleton width="48%" height={20} /><Skeleton width="74%" height={12} />
          </Card>
        ))}
      </div>
      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-12">
        <Card variant="outlined" padding="md" className="space-y-3 lg:col-span-8">
          <Typography variant="subtitle" color="textPrimary">Companions</Typography>
          <SkeletonList announce={false} rows={4} />
        </Card>
        <Card variant="outlined" padding="md" className="space-y-3 lg:col-span-4">
          <Typography variant="subtitle" color="textPrimary">Suggested Companions</Typography>
          <SkeletonList announce={false} rows={3} />
        </Card>
      </div>
    </div>
  );
}
