import type { Metadata } from 'next';
import React from 'react';
import { OnboardingClient } from './OnboardingClient';

export function generateMetadata(): Metadata {
  return {
    title: 'Welcome to Wakeru | Travel Together, Split Smarter',
    description:
      'Plan trips, track shared expenses in 150+ currencies, scan receipts with AI, and settle group debts cleanly.',
  };
}

export default function OnboardingPage() {
  return <OnboardingClient />;
}
