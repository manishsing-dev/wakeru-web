import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import { InsightsClient } from './InsightsClient';
import { RouteLoadingView } from '@/components/common/RouteBoundaries';

export const metadata: Metadata = {
  title: 'Insights | Wakeru',
  description: 'Review spending trends, category mix, and group comparisons.',
};

export default async function InsightsPage({
  searchParams,
}: {
  searchParams: Promise<{ tripId?: string }>;
}) {
  const query = await searchParams;

  return (
    <Suspense fallback={<RouteLoadingView />}>
      <InsightsClient initialTripId={query.tripId} />
    </Suspense>
  );
}
