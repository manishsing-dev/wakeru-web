import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import { PersonProfileClient } from './PersonProfileClient';
import { RouteLoadingView } from '@/components/common/RouteBoundaries';

export const metadata: Metadata = {
  title: 'Companion Ledger | Wakeru',
  description: 'Inspect shared trips, expenses, and net balance with a companion.',
};

export default async function PersonProfilePage({
  params,
}: {
  params: Promise<{ userId: string }>;
}) {
  const { userId } = await params;

  return (
    <Suspense fallback={<RouteLoadingView />}>
      <PersonProfileClient userId={userId} />
    </Suspense>
  );
}
