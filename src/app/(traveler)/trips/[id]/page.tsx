import type { Metadata } from 'next';
import React from 'react';
import { TripDetailsClient } from './TripDetailsClient';

export function generateMetadata(): Metadata {
  return {
    title: 'Trip Workspace | Wakeru',
    description:
      'Collaborate on trip itinerary, shared expenses, multi-currency stops, member balances, and settlements.',
  };
}

export default async function TripDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <TripDetailsClient key={id} tripId={id} />;
}
