import type { Metadata } from 'next';
import React from 'react';
import { ChangePasswordClient } from './ChangePasswordClient';

export function generateMetadata(): Metadata {
  return {
    title: 'Change Password | Wakeru',
    description:
      'Update your TripSplit account password and optionally revoke other active device sessions.',
  };
}

export default function ChangePasswordPage() {
  return <ChangePasswordClient />;
}
