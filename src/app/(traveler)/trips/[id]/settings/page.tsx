import type { Metadata } from 'next';
import React from 'react';
import { TripSettingsClient } from './TripSettingsClient';

export function generateMetadata(): Metadata {
  return {
    title: 'Trip Settings | Wakeru',
    description:
      'Edit trip title, dates, budget, split rules, member permissions, archive state, or permanently delete a trip.',
  };
}

export default async function TripSettingsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <TripSettingsClient tripId={id} />;
}
