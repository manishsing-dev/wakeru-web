import type { Metadata } from 'next';
import React, { Suspense } from 'react';
import { TwoFactorClient } from './TwoFactorClient';

export function generateMetadata(): Metadata {
  return {
    title: 'Two-Factor Verification | Wakeru',
    description:
      'Enter your 6-digit authenticator code or backup recovery code to finish signing in.',
  };
}

export default function TwoFactorPage() {
  return (
    <Suspense fallback={null}>
      <TwoFactorClient />
    </Suspense>
  );
}
