import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import { ExpenseFormClient } from '@/components/expenses/ExpenseFormClient';
import { RouteLoadingView } from '@/components/common/RouteBoundaries';

export const metadata: Metadata = {
  title: 'Create Expense | Wakeru',
  description: 'Create an expense for any of your trips.',
};

export default async function StandaloneCreateExpensePage({
  searchParams,
}: {
  searchParams: Promise<{
    tripId?: string;
    title?: string;
    amount?: string;
    category?: string;
    notes?: string;
    stopId?: string;
  }>;
}) {
  const query = await searchParams;

  return (
    <Suspense fallback={<RouteLoadingView />}>
      <ExpenseFormClient
        mode="add"
        initialTripId={query.tripId}
        presetTitle={query.title}
        presetAmount={query.amount}
        presetCategory={query.category}
        presetNotes={query.notes}
        presetStopId={query.stopId}
      />
    </Suspense>
  );
}
