import type { Metadata } from 'next';
import React, { Suspense } from 'react';
import { AllTripsClient } from './AllTripsClient';

export function generateMetadata(): Metadata {
  return {
    title: 'All Trips | Wakeru',
    description:
      'Filter all trips across active, planning, completed, and archived expeditions.',
  };
}

export default function AllTripsPage() {
  return (
    <Suspense fallback={null}>
      <AllTripsClient />
    </Suspense>
  );
}
