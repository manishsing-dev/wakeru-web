import type { Metadata } from 'next';
import React from 'react';
import { TwoFactorSettingsClient } from './TwoFactorSettingsClient';

export function generateMetadata(): Metadata {
  return {
    title: 'Two-Factor Authentication | Wakeru',
    description:
      'Manage your TOTP authenticator app setup and single-use backup recovery codes.',
  };
}

export default function TwoFactorSettingsPage() {
  return <TwoFactorSettingsClient />;
}
