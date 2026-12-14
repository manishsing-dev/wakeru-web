import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import { ReceiptsClient } from './ReceiptsClient';
import { RouteLoadingView } from '@/components/common/RouteBoundaries';

export const metadata: Metadata = {
  title: 'Receipts | Wakeru',
  description: 'Review uploaded receipts, re-run OCR, edit extracted totals, or convert receipts to trip expenses.',
};

export default async function ReceiptsPage({
  searchParams,
}: {
  searchParams: Promise<{ tripId?: string }>;
}) {
  const query = await searchParams;

  return (
    <Suspense fallback={<RouteLoadingView />}>
      <ReceiptsClient initialTripId={query.tripId} />
    </Suspense>
  );
}
