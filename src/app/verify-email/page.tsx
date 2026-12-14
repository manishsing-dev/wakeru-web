import type { Metadata } from 'next';
import React, { Suspense } from 'react';
import { VerifyEmailClient } from './VerifyEmailClient';

export function generateMetadata(): Metadata {
  return {
    title: 'Verify Your Email | Wakeru',
    description:
      'Confirm your email address to activate your TripSplit account and unlock group expense tracking.',
  };
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={null}>
      <VerifyEmailClient />
    </Suspense>
  );
}
