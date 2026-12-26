'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useInfiniteTripExpenses } from '@/hooks/useExpenses';
import { useTrip, useTripSpendReconciliation } from '@/hooks/useTrips';
import { SpendReconciliationPanel } from '../SpendReconciliationPanel';
import { formatCurrency } from '@/lib/formatters';
import { TripExpenseTimeline } from '../TripExpenseTimeline';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import {
  EmptyState,
  RetryErrorState,
  Skeleton,
} from '@/design-system/components/Feedback';
import { Input } from '@/design-system/components/Input';
import { ScrollableTabs } from '@/design-system/components/SegmentedControl';
import { Typography } from '@/design-system/components/Typography';

const CATEGORY_TABS = [
  { key: 'all', label: 'All' },
  { key: 'food', label: 'Food' },
  { key: 'stay', label: 'Stay' },
  { key: 'transport', label: 'Transport' },
  { key: 'activity', label: 'Activity' },
  { key: 'shopping', label: 'Shopping' },
  { key: 'health', label: 'Health' },
  { key: 'other', label: 'Other' },
];

export function TripExpensesClient({ tripId }: { tripId: string }) {
  const router = useRouter();
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');

  const { data: trip } = useTrip(tripId);
  const reconciliation = useTripSpendReconciliation(tripId);
  const {
    data,
    isLoading,
    isError,
    error,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
    refetch,
  } = useInfiniteTripExpenses(tripId, {
    category: category === 'all' ? undefined : category,
    search: search.trim() || undefined,
  });

  const expenses = useMemo(
    () => data?.pages.flatMap((p) => p?.expenses ?? p?.items ?? []) ?? [],
    [data],
  );

  const baseCurrency = trip?.baseCurrency;
  const loadedBaseAmounts = expenses.map(expense => {
    const explicitBase = expense.amountBase ?? expense.convertedAmountBase;
    if (typeof explicitBase === 'number' && Number.isFinite(explicitBase)) return explicitBase;
    const local = expense.amountLocal ?? expense.amount;
    return baseCurrency && (expense.localCurrency || expense.currency) === baseCurrency &&
      typeof local === 'number' && Number.isFinite(local) ? local : null;
  });
  const loadedBaseSum = baseCurrency && loadedBaseAmounts.every((amount): amount is number => amount !== null)
    ? loadedBaseAmounts.reduce((sum, amount) => sum + amount, 0) : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => router.push(`/trips/${tripId}`)}
            leftIcon={<AppIcon name="arrow-left" size={18} />}
          >
            Back to Trip
          </Button>
          <div>
            <Typography variant="h1" weight="bold" color="textPrimary">
              {trip?.title ? `${trip.title} · Expenses` : 'Trip Expenses'}
            </Typography>
            <Typography variant="caption" color="textSecondary">
              {isLoading ? 'Loading ledger…' : isError ? 'Ledger unavailable' :
                `${expenses.length} loaded item${expenses.length === 1 ? '' : 's'} · Loaded base row sum: ${loadedBaseSum !== null && baseCurrency ? formatCurrency(loadedBaseSum, baseCurrency) : 'Unavailable'}`}
            </Typography>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => router.push(`/receipts?tripId=${encodeURIComponent(tripId)}`)}
            leftIcon={<AppIcon name="receipt" size={16} />}
          >
            Receipts
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => router.push(`/trips/${tripId}/expenses/scan`)}
            leftIcon={<AppIcon name="camera" size={16} />}
          >
            Scan Receipt
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => router.push(`/trips/${tripId}/expenses/add`)}
            leftIcon={<AppIcon name="plus" size={16} />}
          >
            Add Expense
          </Button>
        </div>
      </div>

      <SpendReconciliationPanel state={reconciliation.state} stops={trip?.stops} onRetry={() => void reconciliation.refetch()} />

      <Card variant="outlined" padding="md" className="space-y-3">
        <Input
          placeholder="Filter by description, payer, or stop..."
          value={search}
          onChangeText={setSearch}
          leftIcon={<AppIcon name="search" size={16} />}
        />
        <ScrollableTabs
          tabs={CATEGORY_TABS}
          activeKey={category}
          onChange={setCategory}
          size="sm"
          ariaLabel="Filter trip expenses by category"
        />
      </Card>

      {isLoading ? (
        <div className="space-y-3">
          <Skeleton height={86} />
          <Skeleton height={86} />
        </div>
      ) : isError ? (
        <RetryErrorState
          title="Unable to load trip expenses"
          message={
            error instanceof Error
              ? error.message
              : 'Please try again in a moment.'
          }
          onRetry={() => void refetch()}
        />
      ) : expenses.length === 0 ? (
        <EmptyState
          icon="receipt"
          title="No expenses found"
          description="Add your first trip expense or adjust the active category filter."
          actionLabel="Add Expense"
          onAction={() => router.push(`/trips/${tripId}/expenses/add`)}
        />
      ) : (
        <TripExpenseTimeline
          expenses={expenses}
          members={trip?.members ?? []}
          tripStartDate={trip?.startDate}
          tripEndDate={trip?.endDate}
          hasNextPage={Boolean(hasNextPage)}
          isFetchingNextPage={isFetchingNextPage}
          onExpenseClick={(expense) =>
            router.push(`/expenses/${expense._id || expense.id}`)
          }
          onLoadMore={() => void fetchNextPage()}
        />
      )}
    </div>
  );
}
