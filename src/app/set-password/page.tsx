import type { Metadata } from 'next';
import React, { Suspense } from 'react';
import { SetPasswordClient } from './SetPasswordClient';

export function generateMetadata(): Metadata {
  return {
    title: 'Set Password | Wakeru',
    description:
      'Add a password to your TripSplit account so you can also sign in with your email.',
  };
}

export default function SetPasswordPage() {
  return (
    <Suspense fallback={null}>
      <SetPasswordClient />
    </Suspense>
  );
}
