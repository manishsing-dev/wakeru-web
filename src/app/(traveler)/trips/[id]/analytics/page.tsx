import type { Metadata } from 'next';
import React from 'react';
import { TripAnalyticsClient } from './TripAnalyticsClient';

export function generateMetadata(): Metadata {
  return {
    title: 'Trip Analytics | Wakeru',
    description:
      'Analyze spending breakdown by category, member contributions, and daily trip totals.',
  };
}

export default async function TripAnalyticsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <TripAnalyticsClient tripId={id} />;
}
