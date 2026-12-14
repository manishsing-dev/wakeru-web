import React from 'react';
import type { Metadata } from 'next';
import { ProfileDashboardClient } from './ProfileDashboardClient';

export const metadata: Metadata = {
  title: 'Executive Snapshot | Wakeru',
  description: 'Review net balances, category spending, and action items.',
};

export default function ProfileDashboardPage() {
  return <ProfileDashboardClient />;
}
