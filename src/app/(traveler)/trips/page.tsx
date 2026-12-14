import type { Metadata } from 'next';
import React from 'react';
import { TripsTabClient } from './TripsTabClient';

export function generateMetadata(): Metadata {
  return {
    title: 'My Trips | Wakeru',
    description:
      'Browse active, planning, completed, and archived trips, view invitations, and launch new group journeys.',
  };
}

export default function TripsPage() {
  return <TripsTabClient />;
}
