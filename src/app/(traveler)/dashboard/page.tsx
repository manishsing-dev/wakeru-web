import type { Metadata } from 'next';
import React from 'react';
import { DashboardClient } from './DashboardClient';

export function generateMetadata(): Metadata {
  return {
    title: 'Home Dashboard | Wakeru',
    description:
      'View your net group balances, active expeditions, monthly spending trends, and category breakdown.',
  };
}

export default function DashboardPage() {
  return <DashboardClient />;
}
