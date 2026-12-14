import type { Metadata } from 'next';
import React from 'react';
import { TripInsightsClient } from './TripInsightsClient';

export function generateMetadata(): Metadata {
  return {
    title: 'Trip Insights | Wakeru',
    description:
      'Discover automated spending highlights, savings recommendations, and member participation insights.',
  };
}

export default async function TripInsightsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <TripInsightsClient tripId={id} />;
}
