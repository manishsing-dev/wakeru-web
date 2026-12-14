import type { Metadata } from 'next';
import React from 'react';
import { TripMapClient } from './TripMapClient';

export function generateMetadata(): Metadata {
  return {
    title: 'Trip Route & Expense Map | Wakeru',
    description:
      'Interactive Leaflet map visualizing all itinerary stops, route lines, and geocoded expenses.',
  };
}

export default async function TripMapPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <TripMapClient tripId={id} />;
}
