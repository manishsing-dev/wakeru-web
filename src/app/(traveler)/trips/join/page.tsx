import type { Metadata } from 'next';
import React, { Suspense } from 'react';
import { JoinTripClient } from './JoinTripClient';

export function generateMetadata(): Metadata {
  return {
    title: 'Join Trip | Wakeru',
    description:
      'Enter an 8-character TripSplit invite code to preview trip details and join your crew.',
  };
}

export default function JoinTripPage() {
  return (
    <Suspense fallback={null}>
      <JoinTripClient />
    </Suspense>
  );
}
