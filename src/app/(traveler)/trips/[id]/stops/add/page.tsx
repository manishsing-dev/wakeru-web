import type { Metadata } from 'next';
import React, { Suspense } from 'react';
import { StopFormClient } from '@/components/trips/StopFormClient';

export function generateMetadata(): Metadata {
  return {
    title: 'Add Destination Stop | Wakeru',
    description:
      'Add a city or itinerary leg to your trip with custom local currency and interactive map pin.',
  };
}

export default async function AddStopPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <Suspense fallback={null}>
      <StopFormClient tripId={id} mode="add" />
    </Suspense>
  );
}
