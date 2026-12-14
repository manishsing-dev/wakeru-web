import type { Metadata } from 'next';
import React from 'react';
import { TripSummaryClient } from './TripSummaryClient';

export function generateMetadata(): Metadata {
  return {
    title: 'Trip Summary Report | Wakeru',
    description:
      'Review complete trip totals, stop breakdown, member settlement shares, and printable summary.',
  };
}

export default async function TripSummaryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <TripSummaryClient tripId={id} />;
}
