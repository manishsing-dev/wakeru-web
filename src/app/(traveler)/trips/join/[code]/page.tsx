import type { Metadata } from 'next';
import React, { Suspense } from 'react';
import { JoinTripClient } from '../JoinTripClient';

export function generateMetadata(): Metadata {
  return {
    title: 'Join Trip | Wakeru',
    description:
      'Review trip details from your invite link and join the travel group.',
  };
}

export default async function JoinTripCodePage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  return (
    <Suspense fallback={null}>
      <JoinTripClient initialCode={code} />
    </Suspense>
  );
}
