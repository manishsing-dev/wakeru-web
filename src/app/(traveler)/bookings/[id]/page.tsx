import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import { BookingDetailClient } from './BookingDetailClient';
import { RouteLoadingView } from '@/components/common/RouteBoundaries';

export const metadata: Metadata = {
  title: 'Booking Details | Wakeru',
  description: 'Review your booking status, quote breakdown, and venue arrival info.',
};

export default async function BookingDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return (
    <Suspense fallback={<RouteLoadingView />}>
      <BookingDetailClient bookingId={id} />
    </Suspense>
  );
}
