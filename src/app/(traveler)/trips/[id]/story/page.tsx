import type { Metadata } from 'next';
import React from 'react';
import { TripStoryClient } from './TripStoryClient';

export function generateMetadata(): Metadata {
  return {
    title: 'Trip Story Recap | Wakeru',
    description:
      'Open a private trip passport or revisit your original trip story recap.',
  };
}

export default async function TripStoryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <TripStoryClient key={id} tripId={id} />;
}
