import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import { ExpenseFormClient } from '@/components/expenses/ExpenseFormClient';
import { RouteLoadingView } from '@/components/common/RouteBoundaries';

export const metadata: Metadata = {
  title: 'Edit Expense | Wakeru',
  description: 'Update an existing trip expense and split distribution.',
};

export default async function EditTripExpensePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ expenseId?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;

  return (
    <Suspense fallback={<RouteLoadingView />}>
      <ExpenseFormClient
        mode="edit"
        initialTripId={id}
        expenseId={query.expenseId}
      />
    </Suspense>
  );
}
