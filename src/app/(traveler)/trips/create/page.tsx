import type { Metadata } from 'next';
import React, { Suspense } from 'react';
import { CreateTripClient } from './CreateTripClient';

export function generateMetadata(): Metadata {
  return {
    title: 'Create Trip | Wakeru',
    description:
      'Set up a collaborative multi-stop group trip, currency, budget, split rules, and travel crew.',
  };
}

export default function CreateTripPage() {
  return (
    <Suspense fallback={null}>
      <CreateTripClient />
    </Suspense>
  );
}
