'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { LeafletMap } from '@/components/map/LeafletMap';
import {
  useInfiniteStopExpenses,
  useStopExpenseSummary,
} from '@/hooks/useExpenses';
import {
  useDeleteStop,
  useTrip,
  useUpdateStopRate,
} from '@/hooks/useTrips';
import { formatCurrency, formatDateRange, getCategoryMeta } from '@/lib/formatters';
import { resolveCountryCode, resolveCountryName } from '@/constants/countries';
import { isStopCurrency, savedStopRate, parseStopRate, initialStopRate, STOP_RATE_HELP, STOP_RATE_MIN } from '@/components/trips/stopExchangeRate';
import { TripExpenseTimeline } from '../../TripExpenseTimeline';
import { getStopDisplayLabel } from '../../tripDestinationUtils';
import { showConfirmDialog } from '@/stores/dialog.store';
import { showToast } from '@/stores/toast.store';
import type { IStop } from '@/types/trip.types';
import type { IExpense } from '@/types/expense.types';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import {
  EmptyState,
  RetryErrorState,
  Skeleton,
} from '@/design-system/components/Feedback';
import { GlassCard } from '@/design-system/components/GlassCard';
import { Input } from '@/design-system/components/Input';
import { Typography } from '@/design-system/components/Typography';

interface StopCategoryTotal {
  category: string;
  amount: number;
}

function normalizeCategory(value: string): string {
  const category = value.trim().toLowerCase();
  if (category.includes('food') || category.includes('dining')) return 'food';
  if (
    category.includes('stay') ||
    category.includes('accommodation') ||
    category.includes('hotel')
  ) return 'stay';
  if (
    category.includes('transport') ||
    category.includes('travel')
  ) return 'transport';
  if (
    category.includes('activity') ||
    category.includes('tour')
  ) return 'activity';
  if (category.includes('shop')) return 'shopping';
  if (category.includes('grocery')) return 'groceries';
  if (category.includes('health') || category.includes('medical')) return 'health';
  if (
    category.includes('entertainment') ||
    category.includes('nightlife')
  ) return 'entertainment';
  return category.replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'other';
}

function readCategoryAmount(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    for (const key of ['totalAmount', 'total', 'amount', 'value', 'spent']) {
      const parsed = readCategoryAmount(record[key]);
      if (parsed !== undefined) return parsed;
    }
  }
  return undefined;
}

function categoryEntries(value: unknown): StopCategoryTotal[] {
  const entries: StopCategoryTotal[] = [];
  if (Array.isArray(value)) {
    for (const item of value) {
      if (typeof item !== 'object' || item === null) continue;
      const record = item as Record<string, unknown>;
      const name =
        record.category || record._id || record.name || record.label || record.type;
      const amount = readCategoryAmount(item);
      if (typeof name === 'string' && amount !== undefined && amount > 0) {
        entries.push({ category: normalizeCategory(name), amount });
      }
    }
  } else if (typeof value === 'object' && value !== null) {
    for (const [key, item] of Object.entries(value)) {
      const amount = readCategoryAmount(item);
      if (/^\d+$/.test(key) && typeof item === 'object' && item !== null) {
        const record = item as Record<string, unknown>;
        const name =
          record.category || record._id || record.name || record.label || record.type;
        if (typeof name === 'string' && amount !== undefined && amount > 0) {
          entries.push({ category: normalizeCategory(name), amount });
        }
      } else if (!/^\d+$/.test(key) && amount !== undefined && amount > 0) {
        entries.push({ category: normalizeCategory(key), amount });
      }
    }
  }
  return entries;
}

function historicalBaseAmount(expense:IExpense,baseCurrency:string):number|null {
  if (expense.baseCurrency && expense.baseCurrency!==baseCurrency) return null;
  const explicit=expense.amountBase ?? expense.convertedAmountBase;
  if(typeof explicit==='number'&&Number.isFinite(explicit))return explicit;
  const local=expense.amountLocal ?? expense.amount;
  return (expense.localCurrency||expense.currency)===baseCurrency && typeof local==='number'&&Number.isFinite(local) ? local : null;
}

export function StopDetailsClient({
  tripId,
  stopId,
}: {
  tripId: string;
  stopId: string;
}) {
  const router = useRouter();
  const { data: trip, isLoading: loadingTrip, isError:tripError, refetch:refetchTrip } = useTrip(tripId);
  const {
    data: expensesData,
    isLoading: loadingExpenses,
    isError,
    error,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
    refetch,
  } = useInfiniteStopExpenses(stopId);
  const { data: stopSummary } = useStopExpenseSummary(stopId);
  const updateRateMutation = useUpdateStopRate();
  const deleteStopMutation = useDeleteStop();

  const stop: IStop | undefined = useMemo(
    () => trip?.stops?.find((s) => (s._id || s.id) === stopId),
    [stopId, trip?.stops],
  );

  const [rateInput, setRateInput] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);

  const expenses = useMemo(
    () => expensesData?.pages.flatMap((p) => p?.expenses ?? p?.items ?? []) ?? [],
    [expensesData],
  );

  const baseCurrency = trip?.baseCurrency || 'INR';
  const localCurrency = stop?.currency || baseCurrency;
  const activeRate = savedStopRate(stop?.currency,trip?.baseCurrency,stop?.currentExchangeRate);
  const enteredRate = parseStopRate(localCurrency,baseCurrency,rateInput);

  const totalSpentLocal =
    stop?.totalSpentLocal ??
    expenses.reduce((sum, e) => sum + (e.amountLocal ?? e.amount ?? 0), 0);
  const loadedBaseAmounts=expenses.map(expense=>historicalBaseAmount(expense,baseCurrency));
  const totalSpentBase=typeof stop?.totalSpentBase==='number' && Number.isFinite(stop.totalSpentBase)
    ? stop.totalSpentBase : !loadingExpenses && !isError && !hasNextPage && loadedBaseAmounts.every((amount):amount is number=>amount!==null)
      ? loadedBaseAmounts.reduce((sum,amount)=>sum+amount,0) : null;
  const budgetCap = stop?.budget ?? 0;
  const categoryBreakdown = (() => {
    const fromSummary = categoryEntries(stopSummary?.categoryBreakdown);
    if (fromSummary.length > 0) return fromSummary;

    const totals = new Map<string, number>();
    for (const expense of expenses) {
      const amount=historicalBaseAmount(expense,baseCurrency);
      if (amount===null) return [];
      const category = normalizeCategory(expense.category || 'other');
      totals.set(
        category,
        (totals.get(category) ?? 0) + amount,
      );
    }
    return [...totals.entries()]
      .map(([category, amount]) => ({ category, amount }))
      .sort((a, b) => b.amount - a.amount);
  })();
  const visibleExpenses = selectedCategory
    ? expenses.filter(
        (expense) =>
          normalizeCategory(expense.category || 'other') === selectedCategory,
      )
    : expenses;
  const categoryTotal = categoryBreakdown.reduce(
    (sum, item) => sum + item.amount,
    0,
  );

  const handleUpdateRate = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = isStopCurrency(stop?.currency) && isStopCurrency(trip?.baseCurrency) ? parseStopRate(stop.currency,trip.baseCurrency,rateInput) : null;
    if (num===null) {
      showToast.warning('Invalid Rate', STOP_RATE_HELP);
      return;
    }
    try {
      await updateRateMutation.mutateAsync({
        tripId,
        stopId,
        data: { currentExchangeRate: num },
      });
      setRateInput('');
    } catch (err) {
      showToast.fromError(err, 'Failed to Update Rate');
    }
  };

  const handleDeleteStop = () => {
    const linkedCount = stop?.expenseCount ?? expenses.length;
    if (linkedCount > 0) {
      showToast.warning(
        'Cannot Delete Stop',
        `This stop has ${linkedCount} logged expense(s). Move or delete those expenses first.`,
      );
      return;
    }
    showConfirmDialog({
      title: 'Delete Stop',
      message: 'Remove this destination stop from the trip itinerary?',
      confirmLabel: 'Delete Stop',
      destructive: true,
      onConfirm: () => {
        void deleteStopMutation
          .mutateAsync({ tripId, stopId })
          .then(() => router.replace(`/trips/${tripId}`));
      },
    });
  };

  if (loadingTrip && !stop) {
    return (
      <div className="space-y-4">
        <Skeleton height={48} />
        <Skeleton height={180} />
        <Skeleton height={220} />
      </div>
    );
  }

  if (tripError || (stop && (!isStopCurrency(stop.currency)||!isStopCurrency(trip?.baseCurrency)))) {
    return <RetryErrorState title="Destination currency unavailable" message="The saved stop and trip currencies could not be confirmed. Retry before recording or updating an exchange rate." onRetry={()=>void refetchTrip()}/>;
  }

  if (!stop) {
    return (
      <Card variant="outlined" padding="lg">
        <EmptyState
          icon="map-pin"
          title="Stop Not Found"
          description="This destination stop could not be loaded or may have been removed."
          actionLabel="Back to Trip"
          onAction={() => router.replace(`/trips/${tripId}`)}
        />
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <GlassCard
        padding="lg"
        className="relative overflow-hidden border"
        style={{
          borderColor: 'var(--token-semantic-colors-border-subtle)',
          backgroundImage:
            'linear-gradient(115deg, var(--token-semantic-colors-interaction-primary-soft), var(--token-semantic-colors-surface-overlay) 62%)',
        }}
      >
        <div className="relative flex flex-wrap items-start justify-between gap-5">
          <div className="flex min-w-0 items-start gap-3">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => router.push(`/trips/${tripId}`)}
              leftIcon={<AppIcon name="arrow-left" size={18} />}
            >
              Back to Trip
            </Button>
            <span
              className="mt-1 grid h-14 w-14 shrink-0 place-items-center rounded-2xl text-3xl shadow-sm"
              style={{
                backgroundColor: 'var(--token-semantic-colors-surface-overlay)',
              }}
              aria-hidden="true"
            >
              {stop?.emoji || '📍'}
            </span>
            <div className="min-w-0 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <Typography variant="h1" weight="bold" color="textPrimary">
                  {stop ? getStopDisplayLabel(stop, trip?.title) : 'Stop Details'}
                </Typography>
                <Badge variant="neutral" label={localCurrency} />
                {(stop?.countryCode || stop?.country) ? (
                  <Badge
                    variant="neutral"
                    label={resolveCountryCode(stop.countryCode || stop.country) || ''}
                  />
                ) : null}
              </div>
              <Typography variant="bodySm" color="textSecondary">
                {(stop?.country || stop?.countryCode)
                  ? `${resolveCountryName(stop.country, stop.countryCode)} · `
                  : ''}
                {formatDateRange(stop?.startDate, stop?.endDate)}
              </Typography>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                router.push(`/trips/${tripId}/stops/edit?stopId=${stopId}`)
              }
              leftIcon={<AppIcon name="edit" size={16} />}
            >
              Edit Stop
            </Button>
            <Button
              variant="danger"
              size="sm"
              loading={deleteStopMutation.isPending}
              onClick={handleDeleteStop}
              leftIcon={<AppIcon name="trash-2" size={16} />}
            >
              Delete
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() =>
                router.push(`/trips/${tripId}/expenses/add?stopId=${stopId}`)
              }
              leftIcon={<AppIcon name="plus" size={16} />}
            >
              Add Expense
            </Button>
          </div>
        </div>
      </GlassCard>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-5 space-y-5">
          <GlassCard padding="lg" className="space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <Typography variant="subtitle" weight="bold" color="textPrimary">
                  Spending at this stop
                </Typography>
                <Typography variant="caption" color="textSecondary">
                  Live summary of destination expenses
                </Typography>
              </div>
              <span
                className="grid h-10 w-10 shrink-0 place-items-center rounded-xl"
                style={{
                  backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
                  color: 'var(--token-semantic-colors-interaction-primary-default)',
                }}
              >
                <AppIcon name="wallet" size={19} />
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div
                className="rounded-2xl p-4"
                style={{ backgroundColor: 'var(--token-semantic-colors-surface-sunken)' }}
              >
                <Typography variant="caption" color="textTertiary">
                  LOCAL SPENT
                </Typography>
                <Typography variant="h3" weight="bold" color="textPrimary">
                  {formatCurrency(totalSpentLocal, localCurrency)}
                </Typography>
              </div>
              <div
                className="rounded-2xl p-4"
                style={{ backgroundColor: 'var(--token-semantic-colors-surface-sunken)' }}
              >
                <Typography variant="caption" color="textTertiary">
                  BASE EQUIVALENT
                </Typography>
                <Typography variant="h3" weight="bold" color="primary">
                  {totalSpentBase!==null?formatCurrency(totalSpentBase, baseCurrency):'Unavailable'}
                </Typography>
              </div>
            </div>

            {budgetCap > 0 ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                    Stop budget
                  </span>
                  <span className="font-semibold" style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                    {formatCurrency(budgetCap, localCurrency)}
                  </span>
                </div>
                <div
                  className="h-2.5 overflow-hidden rounded-full"
                  style={{ backgroundColor: 'var(--token-semantic-colors-surface-sunken)' }}
                  role="progressbar"
                  aria-label="Stop budget used"
                  aria-valuenow={Math.min(Math.round((totalSpentLocal / budgetCap) * 100), 100)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${Math.min(Math.max((totalSpentLocal / budgetCap) * 100, 0), 100)}%`,
                      backgroundColor: totalSpentLocal > budgetCap
                        ? 'var(--token-semantic-colors-feedback-danger)'
                        : 'var(--token-semantic-colors-interaction-primary-default)',
                    }}
                  />
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                    {Math.round((totalSpentLocal / budgetCap) * 100)}% used
                  </span>
                  <span style={{ color: totalSpentLocal > budgetCap
                    ? 'var(--token-semantic-colors-feedback-danger)'
                    : 'var(--token-semantic-colors-feedback-success)' }}
                  >
                    {totalSpentLocal > budgetCap
                      ? `${formatCurrency(totalSpentLocal - budgetCap, localCurrency)} over`
                      : `${formatCurrency(budgetCap - totalSpentLocal, localCurrency)} left`}
                  </span>
                </div>
              </div>
            ) : (
              <div
                className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-xs"
                style={{
                  backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                  color: 'var(--token-semantic-colors-text-secondary)',
                }}
              >
                <AppIcon name="info" size={15} />
                No destination budget set yet.
              </div>
            )}

            {localCurrency !== baseCurrency ? (
              <form
                onSubmit={(e) => void handleUpdateRate(e)}
                className="pt-3 border-t space-y-2"
                style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
              >
                <Typography variant="caption" color="textSecondary">
                  {activeRate!==null ? `Active FX rate: 1 ${localCurrency} = ${initialStopRate(localCurrency,baseCurrency,activeRate)} ${baseCurrency}` : 'Active FX rate unavailable. Enter a valid manual rate before logging new expenses.'}
                </Typography>
                <div className="flex gap-2">
                  <Input
                    type="number"
                    label={`New manual rate: 1 ${localCurrency} → ${baseCurrency}`}
                    step="any"
                    min={STOP_RATE_MIN}
                    placeholder={activeRate!==null ? initialStopRate(localCurrency,baseCurrency,activeRate) : 'Enter rate'}
                    error={rateInput && enteredRate===null ? STOP_RATE_HELP : undefined}
                    required
                    value={rateInput}
                    onChangeText={setRateInput}
                  />
                  <Button
                    type="submit"
                    variant="secondary"
                    size="sm"
                    loading={updateRateMutation.isPending}
                    disabled={enteredRate===null}
                  >
                    Update Rate
                  </Button>
                </div>
                <p className="text-xs">Saved rates are not live quotes. Updating the rate applies to future expenses, not previously recorded conversions.</p>
                {stop.rateLastUpdated && Number.isFinite(Date.parse(stop.rateLastUpdated)) && <p className="text-xs">Last updated: {new Date(stop.rateLastUpdated).toISOString().slice(0,10)} UTC</p>}
              </form>
            ) : null}
          </GlassCard>

          {stop.notes ? (
            <Card variant="outlined" padding="md" className="space-y-1.5">
              <Typography variant="overline" weight="bold" color="textTertiary">
                STOP NOTES
              </Typography>
              <Typography variant="bodySm" color="textPrimary">
                {stop.notes}
              </Typography>
            </Card>
          ) : null}

          {typeof stop?.location?.lat === 'number' &&
          typeof stop?.location?.lng === 'number' &&
          (stop.location.lat !== 0 || stop.location.lng !== 0) ? (
            <Card variant="outlined" padding="md" className="space-y-3">
              <Typography variant="subtitle" weight="bold" color="textPrimary">
                Location Map
              </Typography>
              <LeafletMap
                height={220}
                initialRegion={{
                  latitude: stop.location.lat,
                  longitude: stop.location.lng,
                }}
                markers={[
                  {
                    id: stopId,
                    latitude: stop.location.lat,
                    longitude: stop.location.lng,
                    name: stop.name,
                    emoji: stop.emoji || '📍',
                    type: 'stop',
                  },
                ]}
              />
              {stop.location.formattedAddress ? (
                <Typography variant="caption" color="textSecondary">
                  {stop.location.formattedAddress}
                </Typography>
              ) : null}
            </Card>
          ) : null}

          {categoryBreakdown.length > 0 ? (
            <GlassCard padding="md" className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <Typography variant="subtitle" weight="bold" color="textPrimary">
                    Spending mix
                  </Typography>
                  <Typography variant="caption" color="textSecondary">
                    Tap a category to filter expenses
                  </Typography>
                </div>
                {selectedCategory ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setSelectedCategory(null)}
                  >
                    Clear
                  </Button>
                ) : null}
              </div>
              <div className="space-y-2">
                {categoryBreakdown.map(({ category, amount }) => {
                  const selected = selectedCategory === category;
                  const percentage = categoryTotal > 0 ? (amount / categoryTotal) * 100 : 0;
                  const meta = getCategoryMeta(category);
                  return (
                    <button
                      key={category}
                      type="button"
                      onClick={() =>
                        setSelectedCategory(selected ? null : category)
                      }
                      aria-pressed={selected}
                      className="w-full rounded-xl border p-3 text-left transition-colors"
                      style={{
                        borderColor: selected
                          ? 'var(--token-semantic-colors-interaction-primary-default)'
                          : 'var(--token-semantic-colors-border-subtle)',
                        backgroundColor: selected
                          ? 'var(--token-semantic-colors-interaction-primary-soft)'
                          : 'var(--token-semantic-colors-surface-background)',
                      }}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-2">
                          <span aria-hidden="true">{meta.emoji}</span>
                          <span className="truncate text-xs font-semibold" style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                            {meta.label}
                          </span>
                        </span>
                        <span className="shrink-0 text-xs font-bold" style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                          {formatCurrency(amount, baseCurrency)}
                        </span>
                      </span>
                      <span
                        className="mt-2 block h-1.5 overflow-hidden rounded-full"
                        style={{ backgroundColor: 'var(--token-semantic-colors-surface-sunken)' }}
                      >
                        <span
                          className="block h-full rounded-full"
                          style={{
                            width: `${percentage}%`,
                            backgroundColor: 'var(--token-semantic-colors-interaction-primary-default)',
                          }}
                        />
                      </span>
                    </button>
                  );
                })}
              </div>
            </GlassCard>
          ) : null}
        </div>

        <div className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <Typography variant="h3" weight="bold" color="textPrimary">
                Stop Expenses ({visibleExpenses.length})
              </Typography>
              <Typography variant="caption" color="textSecondary">
                {selectedCategory
                  ? `Filtered by ${getCategoryMeta(selectedCategory).label}`
                  : 'Every expense recorded at this destination'}
              </Typography>
            </div>
            {selectedCategory ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setSelectedCategory(null)}
              >
                Show all
              </Button>
            ) : null}
          </div>

          {loadingExpenses ? (
            <div className="space-y-3">
              <Skeleton height={86} />
              <Skeleton height={86} />
            </div>
          ) : isError ? (
            <RetryErrorState
              title="Unable to load stop expenses"
              message={
                error instanceof Error
                  ? error.message
                  : 'Check your connection and retry.'
              }
              onRetry={() => void refetch()}
            />
          ) : expenses.length > 0 && visibleExpenses.length === 0 ? (
            <EmptyState
              icon="filter"
              title="No expenses in this category"
              description="Choose another category or clear the filter to see all stop expenses."
              actionLabel="Show all expenses"
              onAction={() => setSelectedCategory(null)}
            />
          ) : visibleExpenses.length === 0 ? (
            <EmptyState
              icon="receipt"
              title="No expenses at this stop yet"
              description="Log your first meal, stay, or transport bill for this destination."
              actionLabel="Add Stop Expense"
              onAction={() =>
                router.push(`/trips/${tripId}/expenses/add?stopId=${stopId}`)
              }
            />
          ) : (
            <TripExpenseTimeline
              expenses={visibleExpenses}
              members={trip?.members ?? []}
              tripStartDate={stop?.startDate || trip?.startDate}
              tripEndDate={stop?.endDate || trip?.endDate}
              hasNextPage={Boolean(hasNextPage)}
              isFetchingNextPage={isFetchingNextPage}
              onExpenseClick={(expense) =>
                router.push(`/expenses/${expense._id || expense.id}`)
              }
              onLoadMore={() => void fetchNextPage()}
            />
          )}
        </div>
      </div>
    </div>
  );
}
