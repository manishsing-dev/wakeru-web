import type { Metadata } from 'next';
import React from 'react';
import { ReorderStopsClient } from './ReorderStopsClient';

export function generateMetadata(): Metadata {
  return {
    title: 'Reorder Itinerary Stops | Wakeru',
    description:
      'Adjust the sequence of stops in your trip itinerary and save order cleanly.',
  };
}

export default async function ReorderStopsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ReorderStopsClient tripId={id} />;
}
