import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import { ExpenseFormClient } from '@/components/expenses/ExpenseFormClient';
import { RouteLoadingView } from '@/components/common/RouteBoundaries';

export const metadata: Metadata = {
  title: 'Add Expense | Wakeru',
  description: 'Log a shared or personal expense into a trip ledger.',
};

export default async function AddTripExpensePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    title?: string;
    amount?: string;
    bookingCurrency?: string;
    category?: string;
    notes?: string;
    stopId?: string;
  }>;
}) {
  const { id } = await params;
  const query = await searchParams;

  return (
    <Suspense fallback={<RouteLoadingView />}>
      <ExpenseFormClient
        mode="add"
        initialTripId={id}
        presetTitle={query.title}
        presetAmount={query.amount}
        presetBookingCurrency={query.bookingCurrency}
        presetCategory={query.category}
        presetNotes={query.notes}
        presetStopId={query.stopId}
      />
    </Suspense>
  );
}
