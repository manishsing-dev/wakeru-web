import { PageHeroBanner } from '@/design-system/components/PageHeroBanner';
import { Skeleton } from '@/design-system/components/Feedback';
import { AnalyticsLoadingContent } from './AnalyticsLoadingContent';

export default function AnalyticsLoading() {
  return (
    <div className="w-full space-y-5">
      <PageHeroBanner
        eyebrow="SPEND ANALYTICS"
        title="Spending Analytics"
        subtitle="Analyze category distribution, monthly spend velocity, and trip comparisons."
        actions={<div aria-hidden="true" className="flex flex-wrap gap-2"><Skeleton width={58} height={44}/><Skeleton width={58} height={44}/><Skeleton width={92} height={44}/></div>}
      />
      <Skeleton width={246} height={52} />
      <AnalyticsLoadingContent />
    </div>
  );
}
