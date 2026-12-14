import type { Metadata } from 'next';
import React, { Suspense } from 'react';
import { StopFormClient } from '@/components/trips/StopFormClient';

export function generateMetadata(): Metadata {
  return {
    title: 'Edit Destination Stop | Wakeru',
    description:
      'Update destination details, map location, dates, budget, and local currency exchange rate.',
  };
}

export default async function EditStopPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <Suspense fallback={null}>
      <StopFormClient tripId={id} mode="edit" />
    </Suspense>
  );
}
