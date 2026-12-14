import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import { ReceiptConfirmClient } from './ReceiptConfirmClient';
import { RouteLoadingView } from '@/components/common/RouteBoundaries';

export const metadata: Metadata = {
  title: 'Confirm Receipt | Wakeru',
  description: 'Review and save extracted receipt details as an expense.',
};

export default async function ReceiptConfirmPage({
  searchParams,
}: {
  searchParams: Promise<{ receiptId?: string; tripId?: string }>;
}) {
  const query = await searchParams;

  return (
    <Suspense fallback={<RouteLoadingView />}>
      <ReceiptConfirmClient
        receiptId={query.receiptId}
        initialTripId={query.tripId}
      />
    </Suspense>
  );
}
