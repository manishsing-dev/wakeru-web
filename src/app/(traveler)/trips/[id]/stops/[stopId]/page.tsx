import type { Metadata } from 'next';
import React from 'react';
import { StopDetailsClient } from './StopDetailsClient';

export function generateMetadata(): Metadata {
  return {
    title: 'Destination Stop Details | Wakeru',
    description:
      'Inspect local expenses, map pin, contributor totals, and exchange rate for a trip stop.',
  };
}

export default async function TripStopDetailsPage({
  params,
}: {
  params: Promise<{ id: string; stopId: string }>;
}) {
  const { id, stopId } = await params;
  return <StopDetailsClient tripId={id} stopId={stopId} />;
}
