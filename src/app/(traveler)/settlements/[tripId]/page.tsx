import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import { TripSettlementClient } from './TripSettlementClient';
import { RouteLoadingView } from '@/components/common/RouteBoundaries';

export const metadata: Metadata = {
  title: 'Trip Settlement | Wakeru',
  description: 'Inspect and settle balances for this trip.',
};

export default async function TripSettlementPage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;

  return (
    <Suspense fallback={<RouteLoadingView />}>
      <TripSettlementClient tripId={tripId} />
    </Suspense>
  );
}
