import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import { FinanceAddClient } from './FinanceAddClient';
import { RouteLoadingView } from '@/components/common/RouteBoundaries';

export const metadata: Metadata = {
  title: 'Add Finance Entry | Wakeru',
  description: 'Record a personal expense, income, lending, or borrowing entry.',
};

export default async function FinanceAddPage({
  searchParams,
}: {
  searchParams: Promise<{
    type?: string;
    personName?: string;
    personPhone?: string;
    personUserId?: string;
  }>;
}) {
  const query = await searchParams;

  return (
    <Suspense fallback={<RouteLoadingView />}>
      <FinanceAddClient
        initialType={query.type}
        presetPersonName={query.personName}
        presetPersonPhone={query.personPhone}
        presetPersonUserId={query.personUserId}
      />
    </Suspense>
  );
}
