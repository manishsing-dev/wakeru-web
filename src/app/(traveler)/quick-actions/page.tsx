import type { Metadata } from 'next';
import React from 'react';
import { QuickActionsClient } from './QuickActionsClient';

export function generateMetadata(): Metadata {
  return {
    title: 'Quick Actions | Wakeru',
    description:
      'Jump straight into adding an expense, creating a trip, scanning a receipt, settling debts, or opening discovery.',
  };
}

export default function QuickActionsPage() {
  return <QuickActionsClient />;
}
