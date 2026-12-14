import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import { ReceiptUploadClient } from './ReceiptUploadClient';
import { RouteLoadingView } from '@/components/common/RouteBoundaries';

export const metadata: Metadata = {
  title: 'Upload Receipt | Wakeru',
  description: 'Upload or capture a receipt photo to extract expense details.',
};

export default async function ReceiptUploadPage({
  searchParams,
}: {
  searchParams: Promise<{ tripId?: string }>;
}) {
  const query = await searchParams;

  return (
    <Suspense fallback={<RouteLoadingView />}>
      <ReceiptUploadClient initialTripId={query.tripId} />
    </Suspense>
  );
}
