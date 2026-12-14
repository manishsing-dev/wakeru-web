import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import { ExpenseDetailsClient } from './ExpenseDetailsClient';
import { RouteLoadingView } from '@/components/common/RouteBoundaries';

export const metadata: Metadata = {
  title: 'Expense Details | Wakeru',
  description: 'Inspect split balances, receipts, and comments for an expense.',
};

export default async function ExpenseDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return (
    <Suspense fallback={<RouteLoadingView />}>
      <ExpenseDetailsClient expenseId={id} />
    </Suspense>
  );
}
