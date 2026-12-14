import type { Metadata } from 'next';
import React from 'react';
import { ProfileClient } from './ProfileClient';

export function generateMetadata(): Metadata {
  return {
    title: 'Account & Profile | Wakeru',
    description:
      'Manage your TripSplit identity, membership plan, UPI verification, theme, security settings, and workspace mode.',
  };
}

export default function ProfilePage() {
  return <ProfileClient />;
}
