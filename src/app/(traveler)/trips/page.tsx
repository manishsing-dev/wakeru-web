import type { Metadata } from 'next';
import React, { Suspense } from 'react';
import { TripsTabClient } from './TripsTabClient';
import { RouteLoadingView } from '@/components/common/RouteBoundaries';

export function generateMetadata(): Metadata {
  return {
    title: 'My Trips | Wakeru',
    description:
      'Browse active, planning, completed, and archived trips, view invitations, and launch new group journeys.',
  };
}

export default async function TripsPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string; status?: string }>;
}) {
  const query = await searchParams;
  return (
    <Suspense fallback={<RouteLoadingView />}>
      <TripsTabClient initialFilter={query.filter} initialStatus={query.status} />
    </Suspense>
  );
}
