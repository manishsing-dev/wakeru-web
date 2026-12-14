import type { Metadata } from 'next';
import React from 'react';
import { TripLeaderboardClient } from './TripLeaderboardClient';

export function generateMetadata(): Metadata {
  return {
    title: 'Trip Leaderboard | Wakeru',
    description:
      'See who funded the most trip expenses, top contributors, and group podium rankings.',
  };
}

export default async function TripLeaderboardPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <TripLeaderboardClient tripId={id} />;
}
