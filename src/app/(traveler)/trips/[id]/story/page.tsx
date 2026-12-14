import type { Metadata } from 'next';
import React from 'react';
import { TripStoryClient } from './TripStoryClient';

export function generateMetadata(): Metadata {
  return {
    title: 'Trip Story Recap | Wakeru',
    description:
      'Step through an interactive slide story of your trip highlights, spending numbers, and crew roles.',
  };
}

export default async function TripStoryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <TripStoryClient tripId={id} />;
}
