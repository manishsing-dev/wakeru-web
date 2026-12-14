import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import { SettlementsListClient } from './SettlementsListClient';
import { RouteLoadingView } from '@/components/common/RouteBoundaries';

export const metadata: Metadata = {
  title: 'Settlements | Wakeru',
  description: 'Track receivable and payable balances across all your trips.',
};

export default async function SettlementsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const query = await searchParams;

  return (
    <Suspense fallback={<RouteLoadingView />}>
      <SettlementsListClient initialTab={query.tab} />
    </Suspense>
  );
}
