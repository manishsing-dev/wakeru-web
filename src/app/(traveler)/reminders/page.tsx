import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import { RemindersClient } from './RemindersClient';
import { RouteLoadingView } from '@/components/common/RouteBoundaries';

export const metadata: Metadata = {
  title: 'Reminders | Wakeru',
  description: 'Manage active settlement, budget, and travel reminders.',
};

export default async function RemindersPage({
  searchParams,
}: {
  searchParams: Promise<{
    create?: string;
    type?: string;
    targetUserId?: string;
    amount?: string;
    tripId?: string;
  }>;
}) {
  const query = await searchParams;

  return (
    <Suspense fallback={<RouteLoadingView />}>
      <RemindersClient
        initialCreate={query.create === '1'}
        initialType={query.type}
        initialTargetUserId={query.targetUserId}
        initialAmount={query.amount}
        initialTripId={query.tripId}
      />
    </Suspense>
  );
}
