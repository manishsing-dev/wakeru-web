'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { expenseAuditTripId } from '@/lib/expenseAuditHistory';
import { ExpenseAuditHistoryPanel } from '@/components/expense/ExpenseAuditHistoryPanel';
import { useAuth } from '@/features/auth/AuthContext';
import { useDashboardBalances } from '@/hooks/useDashboard';
import { useExpense, useInfiniteMyExpenses } from '@/hooks/useExpenses';
import { formatCurrency, formatDate } from '@/lib/formatters';
import { getExpenseNoteDisplay } from '@/lib/expenseNoteDisplay';
import { getExpenseSplitPresentation } from '@/lib/money';
import { TripExpenseTimeline } from '../trips/[id]/TripExpenseTimeline';
import type { IExpense } from '@/types/expense.types';
import { HeroHorizonBackdrop } from '@/components/dashboard/DashboardArtwork';
import { BackgroundPattern } from '@/components/background-patterns';
import { FilterBar } from '@/design-system/components/FilterBar';
import { AppIcon, type AppIconName } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import {
  EmptyState,
  RetryErrorState,
  Skeleton,
  SkeletonList,
} from '@/design-system/components/Feedback';
import { Input } from '@/design-system/components/Input';
import { LedgerPaginationFooter } from '@/design-system/components/LedgerPaginationFooter';
import { Modal } from '@/design-system/components/Modal';
import { ScrollableTabs } from '@/design-system/components/SegmentedControl';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/components/Table';
import { Typography } from '@/design-system/components/Typography';
import {
  ViewModeToggle,
  type LedgerViewMode,
} from '@/design-system/components/ViewModeToggle';

type ExpenseFilterType = 'all' | 'you_owe' | 'you_paid' | 'unsettled' | 'settled';
type DatePreset =
  | 'all'
  | 'today'
  | 'this_week'
  | 'this_month'
  | 'last_month'
  | 'this_year'
  | 'custom';
type SortOption = 'date_desc' | 'amount_desc' | 'amount_asc';

const FILTER_TABS: Array<{ key: ExpenseFilterType; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'you_owe', label: 'You Owe' },
  { key: 'you_paid', label: 'You Paid' },
  { key: 'unsettled', label: 'Unsettled' },
  { key: 'settled', label: 'Settled' },
];

const DATE_PRESETS: Array<{ key: DatePreset; label: string }> = [
  { key: 'all', label: 'All Time' },
  { key: 'today', label: 'Today' },
  { key: 'this_week', label: 'This Week' },
  { key: 'this_month', label: 'This Month' },
  { key: 'last_month', label: 'Last Month' },
  { key: 'this_year', label: 'This Year' },
  { key: 'custom', label: 'Custom Range' },
];

const TOKEN_SELECT_STYLE: React.CSSProperties = {
  minHeight: 'var(--token-semantic-sizes-touch-target-min)',
  borderRadius: 'var(--token-semantic-radii-control)',
  borderColor: 'var(--token-component-colors-input-border)',
  backgroundColor: 'var(--token-component-colors-input-background)',
  color: 'var(--token-component-colors-input-text)',
  fontSize: 'var(--token-semantic-typography-caption-size)',
  outlineColor: 'var(--token-component-colors-input-focus)',
};

const NUMERIC_STYLE: React.CSSProperties = {
  fontFamily: 'var(--token-semantic-typography-numeric-family)',
  fontVariantNumeric: 'var(--token-semantic-typography-currency-variant)',
};

function toIsoDate(d: Date): string {
  return d.toISOString().split('T')[0];
}

function getDateRange(
  preset: DatePreset,
  customStart: string,
  customEnd: string,
): { startDate?: string; endDate?: string } {
  const now = new Date();
  switch (preset) {
    case 'today':
      return { startDate: toIsoDate(now), endDate: toIsoDate(now) };
    case 'this_week': {
      const start = new Date(now);
      const day = start.getDay();
      start.setDate(start.getDate() - (day === 0 ? 6 : day - 1));
      return { startDate: toIsoDate(start), endDate: toIsoDate(now) };
    }
    case 'this_month':
      return {
        startDate: toIsoDate(new Date(now.getFullYear(), now.getMonth(), 1)),
        endDate: toIsoDate(now),
      };
    case 'last_month':
      return {
        startDate: toIsoDate(new Date(now.getFullYear(), now.getMonth() - 1, 1)),
        endDate: toIsoDate(new Date(now.getFullYear(), now.getMonth(), 0)),
      };
    case 'this_year':
      return {
        startDate: toIsoDate(new Date(now.getFullYear(), 0, 1)),
        endDate: toIsoDate(now),
      };
    case 'custom':
      return {
        startDate: customStart || undefined,
        endDate: customEnd || undefined,
      };
    default:
      return {};
  }
}

type PopulatedRef = {
  _id?: string;
  id?: string;
  firebaseUid?: string;
  displayName?: string;
  name?: string;
  title?: string;
};

function getPayerId(expense: IExpense): string {
  const raw: unknown = expense.paidBy;
  if (!raw) return '';
  if (typeof raw === 'string') return raw;
  if (typeof raw === 'object') {
    const obj = raw as PopulatedRef;
    return obj._id || obj.id || obj.firebaseUid || '';
  }
  return '';
}

function getPayerName(expense: IExpense): string | undefined {
  if (expense.paidByName) return expense.paidByName;
  const raw: unknown = expense.paidBy;
  if (typeof raw === 'object' && raw !== null) {
    const obj = raw as PopulatedRef;
    return obj.displayName || obj.name;
  }
  if (typeof raw === 'string') return raw;
  return undefined;
}

function getTripLabel(expense: IExpense): string | undefined {
  const raw: unknown = expense.tripId;
  if (typeof raw === 'object' && raw !== null) {
    const obj = raw as PopulatedRef;
    return obj.title || obj.name;
  }
  return undefined;
}

function formatCategoryName(category?: string): string {
  return (category || 'General')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function ExpensesTabClient() {
  const router = useRouter();
  const { user, isAuthenticated } = useAuth();
  const identityIds = useMemo(
    () =>
      new Set(
        [user?._id, user?.id, user?.firebaseUid].filter((v): v is string =>
          Boolean(v),
        ),
      ),
    [user?._id, user?.id, user?.firebaseUid],
  );

  const [filterType, setFilterType] = useState<ExpenseFilterType>('all');
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('date_desc');
  const [viewMode, setViewMode] = useState<LedgerViewMode>('timeline');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedExpense, setSelectedExpense] = useState<IExpense | null>(null);

  const {
    data: dashData,
    isLoading: isDashboardLoading,
    isError: isDashboardError,
    fetchStatus: dashboardFetchStatus,
    refetch: refetchDashboardBalances,
  } = useDashboardBalances();
  const dateRange = useMemo(
    () => getDateRange(datePreset, customStartDate, customEndDate),
    [datePreset, customStartDate, customEndDate],
  );
  const apiSortBy = sortBy === 'date_desc' ? 'date' : 'amountBase';

  const {
    data,
    isLoading,
    isError,
    fetchStatus,
    isPlaceholderData,
    isFetching,
    error,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
    refetch,
  } = useInfiniteMyExpenses({
    search: searchQuery.trim() || undefined,
    type: filterType === 'all' ? undefined : filterType,
    isSettled:
      filterType === 'settled'
        ? true
        : filterType === 'unsettled'
          ? false
          : undefined,
    sortBy: apiSortBy,
    startDate: dateRange.startDate,
    endDate: dateRange.endDate,
  });

  const allExpenses = useMemo(() => {
    const pages = data?.pages ?? [];
    return pages.flatMap((page) => {
      if (Array.isArray(page?.expenses)) return page.expenses;
      if (Array.isArray(page?.items)) return page.items;
      return [];
    });
  }, [data]);

  const filteredExpenses = useMemo(() => {
    const filtered = allExpenses.filter((exp) => {
      const payerId = getPayerId(exp);
      const isYouPaid = Boolean(payerId && identityIds.has(payerId));
      const isSettled = Boolean(exp.isSettled);

      if (filterType === 'you_paid') return isYouPaid;
      if (filterType === 'you_owe') return !isYouPaid && !isSettled;
      if (filterType === 'settled') return isSettled;
      if (filterType === 'unsettled') return !isSettled;
      return true;
    });

    if (sortBy === 'amount_desc') {
      return [...filtered].sort(
        (a, b) => (b.amountBase ?? b.amount) - (a.amountBase ?? a.amount),
      );
    }
    if (sortBy === 'amount_asc') {
      return [...filtered].sort(
        (a, b) => (a.amountBase ?? a.amount) - (b.amountBase ?? b.amount),
      );
    }
    return [...filtered].sort((a, b) =>
      (b.date || '').localeCompare(a.date || ''),
    );
  }, [allExpenses, identityIds, filterType, sortBy]);

  const balances = dashData?.balances;
  const groups = Array.isArray(balances?.byCurrency) ? balances.byCurrency : [];
  const mixed = balances?.status === 'mixed' || groups.length > 1;
  const expenseCurrencies = new Set(allExpenses.map((item) =>
    item.amountBase != null ? item.baseCurrency || balances?.baseCurrency : item.localCurrency || item.currency,
  ).filter(Boolean));
  if (balances?.baseCurrency) expenseCurrencies.add(balances.baseCurrency);
  const mixedSpend = mixed || expenseCurrencies.size > 1;
  const serverTotalAmount = (
    data?.pages?.[0] as { totalAmount?: number } | undefined
  )?.totalAmount;
  const totalSpent =
    mixedSpend ? null : typeof serverTotalAmount === 'number'
      ? serverTotalAmount
      : allExpenses.reduce(
          (sum, item) =>
            sum + (item.amountBase ?? item.amountLocal ?? item.amount ?? 0),
          0,
        );
  const unsettledCount = allExpenses.filter((e) => !e.isSettled).length;
  const baseCurrency = balances?.baseCurrency || 'INR';
  const totalExpensesCount = (
    data?.pages?.[0] as { pagination?: { total?: number } } | undefined
  )?.pagination?.total;
  const paginationSummary =
    typeof totalExpensesCount === 'number' && totalExpensesCount > 0
      ? `Showing ${filteredExpenses.length} of ${totalExpensesCount} expenses`
      : filteredExpenses.length > 0
        ? `${filteredExpenses.length} expense${filteredExpenses.length === 1 ? '' : 's'} loaded`
        : undefined;

  const hasActiveFilters =
    filterType !== 'all' || datePreset !== 'all' || searchQuery.trim().length > 0;

  const resetAllFilters = () => {
    setFilterType('all');
    setDatePreset('all');
    setCustomStartDate('');
    setCustomEndDate('');
    setSearchQuery('');
  };

  const selectedId = selectedExpense?._id || selectedExpense?.id || '';
  const { data: fullSelectedExpense, isLoading: isDetailLoading, isFetching: detailFetching, isError: detailError, refetch: refetchDetail } = useExpense(selectedId);
  const detailExpense = isAuthenticated && !detailError && fullSelectedExpense &&
    (fullSelectedExpense._id || fullSelectedExpense.id) === selectedId ? fullSelectedExpense : null;
  const detailNote = detailFetching ? null : getExpenseNoteDisplay(detailExpense?.notes);

  const isExpensesPending = isLoading && !data;
  const isBalancesPending = isDashboardLoading && !balances;
  const hasExpenseRecords = Boolean(data?.pages.length && data.pages.every(page =>
    Array.isArray(page?.expenses) || Array.isArray(page?.items)));
  const isExpensesUnavailable = !isExpensesPending && (!hasExpenseRecords || ((isError || fetchStatus === 'paused') && !data));
  const currencyValid = (value: unknown): value is string => typeof value === 'string' && /^[A-Z]{3}$/.test(value);
  const amountValid = (value: unknown) => typeof value === 'number' && Number.isFinite(value);
  const verifiedBalance = mixed ? (
    groups.length > 0 && groups.every(group => Boolean(group) && currencyValid(group.baseCurrency) &&
      amountValid(group.totalOwed) && amountValid(group.totalLent)) &&
    new Set(groups.map(group => group.baseCurrency)).size === groups.length
  ) : Boolean(balances && currencyValid(balances.baseCurrency) && amountValid(balances.totalOwed) && amountValid(balances.totalLent));
  const isBalancesUnavailable = !isBalancesPending && (isDashboardError || dashboardFetchStatus === 'paused' || !verifiedBalance);


  const summaryCards: Array<{
    key: ExpenseFilterType;
    label: string;
    amount: number | null;
    icon: AppIconName;
    tone: 'primary' | 'positive' | 'negative';
    isPending: boolean;
    isUnavailable: boolean;
    isStale: boolean;
  }> = [
    {
      key: 'all',
      label: 'Total Spent',
      amount: totalSpent,
      icon: 'wallet',
      tone: 'primary',
      isPending: isExpensesPending,
      isUnavailable: isExpensesUnavailable,
      isStale: Boolean((isError || isPlaceholderData) && data),
    },
    {
      key: 'you_paid',
      label: 'You Lent',
      amount: balances?.totalLent ?? 0,
      icon: 'users',
      tone: 'positive',
      isPending: isBalancesPending,
      isUnavailable: isBalancesUnavailable,
      isStale: Boolean(isDashboardError && balances),
    },
    {
      key: 'you_owe',
      label: 'You Owe',
      amount: balances?.totalOwed ?? 0,
      icon: 'trending-down',
      tone: 'negative',
      isPending: isBalancesPending,
      isUnavailable: isBalancesUnavailable,
      isStale: Boolean(isDashboardError && balances),
    },
  ];

  return (
    <div className="w-full min-w-0 space-y-4 lg:flex lg:h-[calc(100dvh-7.5rem)] lg:flex-col lg:overflow-hidden">
      {/* Solid Hero Header */}
      <section
        className="relative isolate shrink-0 overflow-hidden border px-4 py-4 sm:px-6 sm:py-5"
        style={{
          borderRadius: 'var(--token-semantic-radii-card)',
          backgroundColor: 'var(--token-semantic-colors-surface-raised)',
          borderColor: 'var(--token-semantic-colors-border-subtle)',
          boxShadow: 'var(--token-semantic-shadows-card)',
        }}
      >
        <HeroHorizonBackdrop fadeTo="raised" />
        <BackgroundPattern
          variant="hero"
          density="minimal"
          className="absolute inset-0 z-0"
        />

        <div className="relative z-10 flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
          <div className="max-w-xl space-y-1">
            <Typography
              variant="overline"
              weight="bold"
              style={{ color: 'var(--token-semantic-colors-interaction-primary-default)' }}
            >
              TRIP LEDGER
            </Typography>
            <h1
              className="font-extrabold tracking-tight"
              style={{
                fontFamily: 'var(--token-semantic-typography-display-family)',
                fontSize: 'clamp(1.6rem, 1.25rem + 1.4vw, 2.25rem)',
                lineHeight: 'var(--token-primitive-line-height-tight)',
                color: 'var(--token-semantic-colors-text-primary)',
              }}
            >
              Expenses
            </h1>
            <Typography variant="caption" color="textSecondary" weight="medium">
              {unsettledCount > 0
                ? `${unsettledCount} unsettled expense${unsettledCount === 1 ? '' : 's'} · Track, split and settle`
                : 'Track, split and manage your shared trip expenses'}
            </Typography>
            <div
              aria-hidden="true"
              className="mt-1.5 h-0.5 w-24 rounded-full"
              style={{
                background:
                  'linear-gradient(90deg, var(--token-semantic-colors-interaction-primary-default) 0%, transparent 100%)',
              }}
            />
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => router.push('/receipts/upload')}
              leftIcon={<AppIcon name="camera" size={14} />}
            >
              Scan Receipt
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => router.push('/balances')}
              leftIcon={<AppIcon name="pie-chart" size={14} />}
            >
              Balances
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => router.push('/expenses/create')}
              leftIcon={<AppIcon name="plus" size={14} />}
            >
              Add Expense
            </Button>
          </div>
        </div>
      </section>

      {/* 3 Interactive Summary Filter Cards */}
      <div className="grid shrink-0 grid-cols-3 gap-2.5 sm:gap-3">
        {summaryCards.map((item) => {
          const isSelected = filterType === item.key;
          const iconBg =
            item.tone === 'positive'
              ? 'var(--token-semantic-colors-balance-owed-to-me-background)'
              : item.tone === 'negative'
                ? 'var(--token-semantic-colors-balance-i-owe-background)'
                : 'var(--token-semantic-colors-interaction-primary-soft)';
          const iconBorder =
            item.tone === 'positive'
              ? 'var(--token-semantic-colors-feedback-success-border)'
              : item.tone === 'negative'
                ? 'var(--token-semantic-colors-feedback-error-border)'
                : 'var(--token-semantic-colors-border-subtle)';
          const iconColor =
            item.tone === 'positive'
              ? 'var(--token-semantic-colors-balance-owed-to-me-text)'
              : item.tone === 'negative'
                ? 'var(--token-semantic-colors-balance-i-owe-text)'
                : 'var(--token-semantic-colors-interaction-primary-default)';

          return (
            <button
              key={item.key}
              type="button"
              aria-pressed={isSelected}
              onClick={() => setFilterType(item.key)}
              className="flex min-w-0 cursor-pointer flex-col items-center gap-1.5 border p-3 text-center transition-all hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 sm:flex-row sm:gap-3 sm:text-left"
              style={{
                borderRadius: 'var(--token-semantic-radii-card)',
                borderColor: isSelected
                  ? 'var(--token-semantic-colors-interaction-primary-default)'
                  : 'var(--token-semantic-colors-border-subtle)',
                backgroundColor: isSelected
                  ? 'var(--token-semantic-colors-interaction-primary-soft)'
                  : 'var(--token-semantic-colors-surface-raised)',
                boxShadow: isSelected ? 'var(--token-semantic-shadows-card)' : undefined,
                outlineColor: 'var(--token-semantic-colors-focus-ring)',
              }}
            >
              <span
                aria-hidden="true"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center border sm:h-9 sm:w-9"
                style={{
                  borderRadius: 'var(--token-semantic-radii-control)',
                  backgroundColor: iconBg,
                  borderColor: iconBorder,
                  color: iconColor,
                }}
              >
                <AppIcon name={item.icon} size={16} />
              </span>

              <div className="min-w-0 flex-1">
                {item.isPending ? (
                  <div className="space-y-1" aria-busy="true" aria-label={`Loading ${item.label}`}>
                    <Skeleton height={22} width={88} />
                    <Typography variant="caption" color="textSecondary" truncate className="block">
                      {item.label} · Loading…
                    </Typography>
                  </div>
                ) : item.isUnavailable ? (
                  <>
                    <p
                      className="truncate text-sm font-bold sm:text-base"
                      style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                    >
                      Unavailable
                    </p>
                    <Typography variant="caption" color="textSecondary" truncate className="block">
                      {item.label}
                    </Typography>
                  </>
                ) : (
                  <>
                    <p
                      className="truncate text-sm font-extrabold tabular-nums sm:text-base"
                      style={{
                        ...NUMERIC_STYLE,
                        color:
                          item.tone === 'positive'
                            ? 'var(--token-semantic-colors-balance-owed-to-me-text)'
                            : item.tone === 'negative'
                              ? 'var(--token-semantic-colors-balance-i-owe-text)'
                              : 'var(--token-semantic-colors-text-primary)',
                      }}
                    >
                      {item.key !== 'all' && mixed && groups.length > 0
                        ? groups.map((group) => (
                            <span className="block" key={group.baseCurrency}>
                              {group.baseCurrency} {formatCurrency(item.key === 'you_paid' ? group.totalLent : group.totalOwed, group.baseCurrency)}
                            </span>
                          ))
                        : item.amount === null || mixed ? 'Multiple currencies' : formatCurrency(item.amount, baseCurrency)}
                    </p>
                    <Typography variant="caption" color="textSecondary" truncate className="block">
                      {item.label}
                      {item.isStale ? ' (stale)' : ''}
                    </Typography>
                  </>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Search + Compact Filters & Sort Toolbar */}
      <Card variant="outlined" padding="sm" className="shrink-0">
        <FilterBar
          searchValue={searchQuery}
          onSearchChange={setSearchQuery}
          searchPlaceholder="Search description, trip, or category..."
          activeFilterCount={Number(filterType !== 'all') + Number(datePreset !== 'all')}
          onResetFilters={() => {
            setFilterType('all');
            setDatePreset('all');
            setCustomStartDate('');
            setCustomEndDate('');
          }}
          trailing={
            <>
            <select
              aria-label="Sort expenses"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="min-w-0 border px-3 py-2 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2"
              style={TOKEN_SELECT_STYLE}
            >
              <option value="date_desc">Newest First</option>
              <option value="amount_desc">Highest Amount</option>
              <option value="amount_asc">Lowest Amount</option>
            </select>
            <ViewModeToggle
              value={viewMode}
              onChange={setViewMode}
              ariaLabel="Switch expenses view"
            />
            </>
          }
        >
            <ScrollableTabs
              tabs={FILTER_TABS}
              activeKey={filterType}
              onChange={setFilterType}
              size="sm"
              ariaLabel="Filter expenses"
            />
            <select
              aria-label="Filter expenses by date range"
              value={datePreset}
              onChange={(e) => setDatePreset(e.target.value as DatePreset)}
              className="min-w-0 w-full border px-3 py-2 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2"
              style={TOKEN_SELECT_STYLE}
            >
              {DATE_PRESETS.map((preset) => (
                <option key={preset.key} value={preset.key}>
                  {preset.label}
                </option>
              ))}
            </select>
        {datePreset === 'custom' ? (
          <div
            className="grid grid-cols-1 gap-3 border-t pt-3 sm:grid-cols-2"
            style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
          >
            <Input
              label="Start Date"
              type="date"
              max={customEndDate || undefined}
              value={customStartDate}
              onChangeText={setCustomStartDate}
            />
            <Input
              label="End Date"
              type="date"
              min={customStartDate || undefined}
              value={customEndDate}
              onChangeText={setCustomEndDate}
            />
          </div>
        ) : null}
        </FilterBar>
      </Card>

      {isBalancesUnavailable ? (
        <div role="status" className="flex items-center justify-between gap-2 text-xs text-secondary">
          <span>Current balances unavailable.</span>
          <Button size="sm" variant="outline" onClick={() => void refetchDashboardBalances()}>
            Retry balances
          </Button>
        </div>
      ) : null}
      {isPlaceholderData && isFetching ? <p role="status" className="text-xs text-secondary">Updating results… previous results shown until refreshed.</p> : null}

      {/* Expense List / Table Container */}
      <div className="w-full min-w-0 lg:flex lg:min-h-0 lg:flex-1 lg:flex-col">
        {isLoading ? (
          <div className="overflow-y-auto">
            <SkeletonList label="Loading expenses…" kind={viewMode === 'table' ? 'table' : 'expense'} />
          </div>
        ) : isExpensesUnavailable || isError ? (
          <div className="overflow-y-auto">
            <RetryErrorState
              title="Unable to load expenses"
              message={
                error instanceof Error
                  ? error.message
                  : 'Check your connection and try again.'
              }
              isRetrying={isFetching}
              onRetry={() => void refetch()}
            />
          </div>
        ) : filteredExpenses.length === 0 ? (
          <Card variant="outlined" padding="lg" className="overflow-y-auto">
            <EmptyState
              icon="receipt"
              title="No expenses match these filters"
              description="Try clearing a filter or create a new shared trip expense."
              actionLabel="Add Expense"
              onAction={() => router.push('/expenses/create')}
              secondaryActionLabel={hasActiveFilters ? 'Reset Filters' : undefined}
              onSecondaryAction={hasActiveFilters ? resetAllFilters : undefined}
            />
          </Card>
        ) : viewMode === 'table' ? (
          <Card
            variant="outlined"
            padding="none"
            className="flex w-full flex-col overflow-hidden lg:min-h-0 lg:flex-1"
          >
            <Table containerClassName="border-0 rounded-none lg:flex-1 lg:min-h-0 lg:overflow-y-auto">
              <TableHeader className="sticky top-0 z-10">
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Paid By</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredExpenses.map((exp, idx) => {
                  const rowId = exp._id || exp.id || `exp-${idx}`;
                  const payerId = getPayerId(exp);
                  const isYouPaid = Boolean(payerId && identityIds.has(payerId));
                  const rawPayer = getPayerName(exp);
                  const payerLabel = isYouPaid
                    ? 'You'
                    : rawPayer && rawPayer !== payerId
                      ? rawPayer
                      : 'Member';
                  const tripLabel = getTripLabel(exp);
                  const categoryLabel = formatCategoryName(exp.category);
                  const currency = exp.amountLocal == null && exp.amountBase != null
                    ? exp.baseCurrency || baseCurrency
                    : exp.localCurrency || exp.currency || baseCurrency;
                  const amount = exp.amountLocal ?? exp.amountBase ?? exp.amount ?? 0;

                  return (
                    <TableRow
                      key={rowId}
                      onClick={() => setSelectedExpense(exp)}
                      className="cursor-pointer transition-colors hover:bg-surface-muted"
                    >
                      <TableCell
                        className="whitespace-nowrap text-xs tabular-nums"
                        style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                      >
                        {exp.date ? formatDate(exp.date) : '—'}
                      </TableCell>
                      <TableCell className="max-w-[260px]">
                        <Typography variant="bodySm" weight="semibold" color="textPrimary" truncate>
                          {exp.title || exp.description || 'Expense'}
                        </Typography>
                        {tripLabel ? (
                          <Typography variant="caption" color="textSecondary" truncate>
                            {tripLabel}
                          </Typography>
                        ) : null}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs">
                        <Badge variant="neutral" size="sm">
                          {categoryLabel}
                        </Badge>
                      </TableCell>
                      <TableCell
                        className="whitespace-nowrap text-xs font-medium"
                        style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                      >
                        {payerLabel}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <Badge
                          variant={exp.isSettled ? 'success' : 'warning'}
                          size="sm"
                        >
                          {exp.isSettled ? 'Settled' : 'Unsettled'}
                        </Badge>
                      </TableCell>
                      <TableCell
                        className="whitespace-nowrap text-right font-bold tabular-nums"
                        style={NUMERIC_STYLE}
                      >
                        {formatCurrency(amount, currency)}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            <LedgerPaginationFooter
              hasNextPage={Boolean(hasNextPage)}
              isFetchingNextPage={isFetchingNextPage}
              onLoadMore={() => void fetchNextPage()}
              summaryLabel={paginationSummary}
            />
          </Card>
        ) : (
          <TripExpenseTimeline
            expenses={filteredExpenses}
            newestFirst
            scrollFocusEffect
            containerClassName="lg:flex-1 lg:min-h-0 lg:overflow-y-auto"
            footerNote={paginationSummary}
            hasNextPage={Boolean(hasNextPage)}
            isFetchingNextPage={isFetchingNextPage}
            onExpenseClick={setSelectedExpense}
            onLoadMore={() => void fetchNextPage()}
          />
        )}
      </div>

      {/* Quick Expense Inspection Modal */}
      <Modal
        isOpen={Boolean(selectedExpense)}
        onClose={() => setSelectedExpense(null)}
        title={detailExpense?.title || detailExpense?.description || 'Expense Details'}
        description={detailExpense ? getTripLabel(detailExpense) : undefined}
        size="md"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setSelectedExpense(null)}>
              Close
            </Button>
            {detailExpense && selectedId ? (
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setSelectedExpense(null);
                  router.push(`/expenses/${selectedId}`);
                }}
                rightIcon={<AppIcon name="arrow-right" size={14} />}
              >
                Open Full Expense
              </Button>
            ) : null}
          </div>
        }
      >
        {detailExpense ? (
          <div className="space-y-4">
            {/* Total & Settlement Banner */}
            <div
              className="flex flex-wrap items-center justify-between gap-3 border p-3.5"
              style={{
                borderRadius: 'var(--token-semantic-radii-control)',
                borderColor: 'var(--token-semantic-colors-border-subtle)',
                backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
              }}
            >
              <div>
                <Typography variant="overline" weight="bold" color="textTertiary">
                  TOTAL AMOUNT
                </Typography>
                <p
                  className="mt-0.5 text-2xl font-extrabold tracking-tight tabular-nums"
                  style={{
                    ...NUMERIC_STYLE,
                    color: 'var(--token-semantic-colors-text-primary)',
                  }}
                >
                  {formatCurrency(
                    detailExpense.amountLocal ?? detailExpense.amount,
                    detailExpense.localCurrency || detailExpense.currency || baseCurrency,
                  )}
                </p>
              </div>
              <Badge
                variant={detailExpense.isSettled ? 'success' : 'warning'}
                size="sm"
              >
                {detailExpense.isSettled ? 'SETTLED' : 'UNSETTLED'}
              </Badge>
            </div>

            {/* Metadata Grid */}
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div
                className="border p-3"
                style={{
                  borderRadius: 'var(--token-semantic-radii-control)',
                  borderColor: 'var(--token-semantic-colors-border-subtle)',
                  backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                }}
              >
                <span
                  className="block"
                  style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                >
                  Paid By
                </span>
                <span
                  className="mt-0.5 block truncate font-bold"
                  style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                >
                  {getPayerName(detailExpense) || 'Member'}
                </span>
              </div>

              <div
                className="border p-3"
                style={{
                  borderRadius: 'var(--token-semantic-radii-control)',
                  borderColor: 'var(--token-semantic-colors-border-subtle)',
                  backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                }}
              >
                <span
                  className="block"
                  style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                >
                  Date
                </span>
                <span
                  className="mt-0.5 block font-bold tabular-nums"
                  style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                >
                  {detailExpense.date ? formatDate(detailExpense.date) : '—'}
                </span>
              </div>

              {detailExpense.category ? (
                <div
                  className="border p-3"
                  style={{
                    borderRadius: 'var(--token-semantic-radii-control)',
                    borderColor: 'var(--token-semantic-colors-border-subtle)',
                    backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                  }}
                >
                  <span
                    className="block"
                    style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                  >
                    Category
                  </span>
                  <span
                    className="mt-0.5 block font-bold"
                    style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                  >
                    {formatCategoryName(detailExpense.category)}
                  </span>
                </div>
              ) : null}

              {getTripLabel(detailExpense) ? (
                <div
                  className="border p-3"
                  style={{
                    borderRadius: 'var(--token-semantic-radii-control)',
                    borderColor: 'var(--token-semantic-colors-border-subtle)',
                    backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                  }}
                >
                  <span
                    className="block"
                    style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                  >
                    Trip
                  </span>
                  <span
                    className="mt-0.5 block truncate font-bold"
                    style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                  >
                    {getTripLabel(detailExpense)}
                  </span>
                </div>
              ) : null}
            </div>

            {detailNote !== null ? (
              <div
                className="border p-3 text-xs leading-relaxed"
                style={{
                  borderRadius: 'var(--token-semantic-radii-control)',
                  borderColor: 'var(--token-semantic-colors-border-subtle)',
                  backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                  color: 'var(--token-semantic-colors-text-secondary)',
                }}
              >
                <strong style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                  Notes:
                </strong>{' '}
                {detailNote}
              </div>
            ) : null}

            {Array.isArray(detailExpense.splits) &&
            detailExpense.splits.length > 0 ? (
              <div className="space-y-2">
                <Typography variant="overline" weight="bold" color="textTertiary">
                  SPLIT BREAKDOWN ({detailExpense.splits.length})
                </Typography>
                <div
                  className="overflow-hidden border"
                  style={{
                    borderRadius: 'var(--token-semantic-radii-control)',
                    borderColor: 'var(--token-semantic-colors-border-subtle)',
                    backgroundColor: 'var(--token-semantic-colors-surface-raised)',
                  }}
                >
                  {detailExpense.splits.map((s, idx) => {
                    const presentation = getExpenseSplitPresentation(s, idx);
                    return (
                      <div
                        key={s.userId || idx}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                        style={
                          idx > 0
                            ? {
                                borderTop:
                                  '1px solid var(--token-semantic-colors-border-subtle)',
                              }
                            : undefined
                        }
                      >
                        <span
                          className="truncate font-semibold"
                          style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                        >
                          {presentation.name}
                        </span>
                        <span
                          className="shrink-0 font-bold tabular-nums"
                          style={{
                            ...NUMERIC_STYLE,
                            color: 'var(--token-semantic-colors-text-primary)',
                          }}
                        >
                          {formatCurrency(
                            presentation.amount,
                            detailExpense.localCurrency ||
                              detailExpense.currency ||
                              baseCurrency,
                          )}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}
            {selectedId && <ExpenseAuditHistoryPanel expenseId={selectedId} tripId={expenseAuditTripId(detailExpense.tripId)} />}
          </div>
        ) : selectedId ? (
          isDetailLoading || detailFetching ? <Skeleton height={120} /> :
          <RetryErrorState title="Expense details unavailable" message="The selected expense could not be loaded." onRetry={()=>void refetchDetail()} />
        ) : null}
      </Modal>
    </div>
  );
}// 'use client';

// import React, { useMemo, useState } from 'react';
// import { useRouter } from 'next/navigation';
// import { useAuth } from '@/features/auth/AuthContext';
// import { useDashboard } from '@/hooks/useDashboard';
// import { useInfiniteMyExpenses } from '@/hooks/useExpenses';
// import { formatCurrency, formatDate } from '@/lib/formatters';
// import { getExpenseSplitPresentation } from '@/lib/money';
// import { TripExpenseTimeline } from '../trips/[id]/TripExpenseTimeline';
// import type { IExpense } from '@/types/expense.types';
// import { HeroHorizonBackdrop } from '@/components/dashboard/DashboardArtwork';
// import { BackgroundPattern } from '@/components/background-patterns';
// import { AppIcon } from '@/design-system/components/AppIcon';
// import { Badge } from '@/design-system/components/Badge';
// import { Button } from '@/design-system/components/Button';
// import { Card } from '@/design-system/components/Card';
// import {
//   EmptyState,
//   RetryErrorState,
//   Skeleton,
// } from '@/design-system/components/Feedback';
// import { GlassCard } from '@/design-system/components/GlassCard';
// import { Input } from '@/design-system/components/Input';
// import { LedgerPaginationFooter } from '@/design-system/components/LedgerPaginationFooter';
// import { Modal } from '@/design-system/components/Modal';
// import { ScrollableTabs } from '@/design-system/components/SegmentedControl';
// import {
//   Table,
//   TableBody,
//   TableCell,
//   TableHead,
//   TableHeader,
//   TableRow,
// } from '@/design-system/components/Table';
// import { Typography } from '@/design-system/components/Typography';
// import {
//   ViewModeToggle,
//   type LedgerViewMode,
// } from '@/design-system/components/ViewModeToggle';

// type ExpenseFilterType = 'all' | 'you_owe' | 'you_paid' | 'unsettled' | 'settled';
// type DatePreset =
//   | 'all'
//   | 'today'
//   | 'this_week'
//   | 'this_month'
//   | 'last_month'
//   | 'this_year'
//   | 'custom';
// type SortOption = 'date_desc' | 'amount_desc' | 'amount_asc';

// const FILTER_TABS: Array<{ key: ExpenseFilterType; label: string }> = [
//   { key: 'all', label: 'All' },
//   { key: 'you_owe', label: 'You Owe' },
//   { key: 'you_paid', label: 'You Paid' },
//   { key: 'unsettled', label: 'Unsettled' },
//   { key: 'settled', label: 'Settled' },
// ];

// const DATE_PRESETS: Array<{ key: DatePreset; label: string }> = [
//   { key: 'all', label: 'All Time' },
//   { key: 'today', label: 'Today' },
//   { key: 'this_week', label: 'This Week' },
//   { key: 'this_month', label: 'This Month' },
//   { key: 'last_month', label: 'Last Month' },
//   { key: 'this_year', label: 'This Year' },
//   { key: 'custom', label: 'Custom Range' },
// ];

// function toIsoDate(d: Date): string {
//   return d.toISOString().split('T')[0];
// }

// function getDateRange(
//   preset: DatePreset,
//   customStart: string,
//   customEnd: string,
// ): { startDate?: string; endDate?: string } {
//   const now = new Date();
//   switch (preset) {
//     case 'today':
//       return { startDate: toIsoDate(now), endDate: toIsoDate(now) };
//     case 'this_week': {
//       const start = new Date(now);
//       const day = start.getDay();
//       start.setDate(start.getDate() - (day === 0 ? 6 : day - 1));
//       return { startDate: toIsoDate(start), endDate: toIsoDate(now) };
//     }
//     case 'this_month':
//       return {
//         startDate: toIsoDate(new Date(now.getFullYear(), now.getMonth(), 1)),
//         endDate: toIsoDate(now),
//       };
//     case 'last_month':
//       return {
//         startDate: toIsoDate(new Date(now.getFullYear(), now.getMonth() - 1, 1)),
//         endDate: toIsoDate(new Date(now.getFullYear(), now.getMonth(), 0)),
//       };
//     case 'this_year':
//       return {
//         startDate: toIsoDate(new Date(now.getFullYear(), 0, 1)),
//         endDate: toIsoDate(now),
//       };
//     case 'custom':
//       return {
//         startDate: customStart || undefined,
//         endDate: customEnd || undefined,
//       };
//     default:
//       return {};
//   }
// }

// type PopulatedRef = {
//   _id?: string;
//   id?: string;
//   firebaseUid?: string;
//   displayName?: string;
//   name?: string;
//   title?: string;
// };

// function getPayerId(expense: IExpense): string {
//   const raw: unknown = expense.paidBy;
//   if (!raw) return '';
//   if (typeof raw === 'string') return raw;
//   if (typeof raw === 'object') {
//     const obj = raw as PopulatedRef;
//     return obj._id || obj.id || obj.firebaseUid || '';
//   }
//   return '';
// }

// function getPayerName(expense: IExpense): string | undefined {
//   if (expense.paidByName) return expense.paidByName;
//   const raw: unknown = expense.paidBy;
//   if (typeof raw === 'object' && raw !== null) {
//     const obj = raw as PopulatedRef;
//     return obj.displayName || obj.name;
//   }
//   if (typeof raw === 'string') return raw;
//   return undefined;
// }

// function getTripLabel(expense: IExpense): string | undefined {
//   const raw: unknown = expense.tripId;
//   if (typeof raw === 'object' && raw !== null) {
//     const obj = raw as PopulatedRef;
//     return obj.title || obj.name;
//   }
//   return undefined;
// }

// export function ExpensesTabClient() {
//   const router = useRouter();
//   const { user } = useAuth();
//   const identityIds = useMemo(
//     () =>
//       new Set(
//         [user?._id, user?.id, user?.firebaseUid].filter((v): v is string =>
//           Boolean(v),
//         ),
//       ),
//     [user?._id, user?.id, user?.firebaseUid],
//   );

//   const [filterType, setFilterType] = useState<ExpenseFilterType>('all');
//   const [datePreset, setDatePreset] = useState<DatePreset>('all');
//   const [customStartDate, setCustomStartDate] = useState('');
//   const [customEndDate, setCustomEndDate] = useState('');
//   const [sortBy, setSortBy] = useState<SortOption>('date_desc');
//   const [viewMode, setViewMode] = useState<LedgerViewMode>('timeline');
//   const [searchQuery, setSearchQuery] = useState('');
//   const [selectedExpense, setSelectedExpense] = useState<IExpense | null>(null);

//   const { data: dashData } = useDashboard();
//   const dateRange = useMemo(
//     () => getDateRange(datePreset, customStartDate, customEndDate),
//     [datePreset, customStartDate, customEndDate],
//   );
//   const apiSortBy = sortBy === 'date_desc' ? 'date' : 'amountBase';

//   const {
//     data,
//     isLoading,
//     isError,
//     error,
//     hasNextPage,
//     fetchNextPage,
//     isFetchingNextPage,
//     refetch,
//   } = useInfiniteMyExpenses({
//     search: searchQuery.trim() || undefined,
//     type: filterType === 'all' ? undefined : filterType,
//     isSettled:
//       filterType === 'settled'
//         ? true
//         : filterType === 'unsettled'
//           ? false
//           : undefined,
//     sortBy: apiSortBy,
//     startDate: dateRange.startDate,
//     endDate: dateRange.endDate,
//   });

//   const allExpenses = useMemo(() => {
//     const pages = data?.pages ?? [];
//     return pages.flatMap((page) => {
//       if (Array.isArray(page?.expenses)) return page.expenses;
//       if (Array.isArray(page?.items)) return page.items;
//       return [];
//     });
//   }, [data]);

//   const filteredExpenses = useMemo(() => {
//     const filtered = allExpenses.filter((exp) => {
//       const payerId = getPayerId(exp);
//       const isYouPaid = Boolean(payerId && identityIds.has(payerId));
//       const isSettled = Boolean(exp.isSettled);

//       if (filterType === 'you_paid') return isYouPaid;
//       if (filterType === 'you_owe') return !isYouPaid && !isSettled;
//       if (filterType === 'settled') return isSettled;
//       if (filterType === 'unsettled') return !isSettled;
//       return true;
//     });

//     if (sortBy === 'amount_desc') {
//       return [...filtered].sort(
//         (a, b) => (b.amountBase ?? b.amount) - (a.amountBase ?? a.amount),
//       );
//     }
//     if (sortBy === 'amount_asc') {
//       return [...filtered].sort(
//         (a, b) => (a.amountBase ?? a.amount) - (b.amountBase ?? b.amount),
//       );
//     }
//     return [...filtered].sort((a, b) =>
//       (b.date || '').localeCompare(a.date || ''),
//     );
//   }, [allExpenses, identityIds, filterType, sortBy]);

//   const balances = dashData?.balances;
//   const serverTotalAmount = (
//     data?.pages?.[0] as { totalAmount?: number } | undefined
//   )?.totalAmount;
//   const totalSpent =
//     typeof serverTotalAmount === 'number'
//       ? serverTotalAmount
//       : allExpenses.reduce(
//           (sum, item) =>
//             sum + (item.amountBase ?? item.amountLocal ?? item.amount ?? 0),
//           0,
//         );
//   const unsettledCount = allExpenses.filter((e) => !e.isSettled).length;
//   const baseCurrency = balances?.baseCurrency || 'INR';
//   const totalExpensesCount = (
//     data?.pages?.[0] as { pagination?: { total?: number } } | undefined
//   )?.pagination?.total;
//   const paginationSummary =
//     typeof totalExpensesCount === 'number' && totalExpensesCount > 0
//       ? `Showing ${filteredExpenses.length} of ${totalExpensesCount} expenses`
//       : filteredExpenses.length > 0
//         ? `${filteredExpenses.length} expense${filteredExpenses.length === 1 ? '' : 's'} loaded`
//         : undefined;

//   const selectedId = selectedExpense?._id || selectedExpense?.id || '';

//   return (
//     <div className="w-full min-w-0 space-y-4 lg:flex lg:h-[calc(100dvh-7.5rem)] lg:flex-col lg:overflow-hidden">
//       {/* Atmospheric Expenses Hero Header */}
//       <section
//         className="relative isolate shrink-0 overflow-hidden border px-4 py-4 sm:px-6 sm:py-5"
//         style={{
//           borderRadius: 'var(--token-semantic-radii-card)',
//           backgroundColor:
//             'color-mix(in oklab, var(--token-semantic-colors-surface-raised) 88%, transparent)',
//           borderColor: 'var(--token-semantic-colors-border-subtle)',
//           boxShadow: 'var(--token-semantic-shadows-card)',
//         }}
//       >
//         <HeroHorizonBackdrop />
//         <BackgroundPattern
//           variant="hero"
//           density="subtle"
//           className="absolute inset-0 z-0"
//         />

//         <div className="relative z-10 flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
//           <div className="max-w-xl space-y-1">
//             <Typography
//               variant="caption"
//               weight="bold"
//               style={{ color: 'var(--token-semantic-colors-interaction-primary-default)' }}
//             >
//               Trip Expenses
//             </Typography>
//             <h1
//               className="font-extrabold tracking-tight"
//               style={{
//                 fontFamily: 'var(--token-semantic-typography-display-family)',
//                 fontSize: 'clamp(1.65rem, 1.3rem + 1.4vw, 2.35rem)',
//                 lineHeight: 'var(--token-primitive-line-height-tight)',
//                 color: 'var(--token-semantic-colors-text-primary)',
//               }}
//             >
//               Expenses
//             </h1>
//             <Typography variant="caption" color="textSecondary" weight="medium">
//               {unsettledCount > 0
//                 ? `${unsettledCount} unsettled expense${unsettledCount === 1 ? '' : 's'} · Track, split and settle`
//                 : 'Track, split and manage your trip expenses'}
//             </Typography>
//             <div
//               aria-hidden="true"
//               className="mt-1.5 h-0.5 w-24 rounded-full"
//               style={{
//                 background:
//                   'linear-gradient(90deg, var(--token-semantic-colors-interaction-primary-default) 0%, transparent 100%)',
//               }}
//             />
//           </div>

//           <div className="flex flex-wrap items-center gap-2 shrink-0">
//             <Button
//               variant="glass"
//               size="sm"
//               onClick={() => router.push('/receipts/upload')}
//               leftIcon={<AppIcon name="camera" size={15} />}
//               style={{ borderRadius: 'var(--token-semantic-radii-pill)' }}
//             >
//               Scan Receipt
//             </Button>
//             <Button
//               variant="glass"
//               size="sm"
//               onClick={() => router.push('/balances')}
//               leftIcon={<AppIcon name="pie-chart" size={15} />}
//               style={{ borderRadius: 'var(--token-semantic-radii-pill)' }}
//             >
//               Balances
//             </Button>
//             <Button
//               variant="primary"
//               size="sm"
//               onClick={() => router.push('/expenses/create')}
//               leftIcon={<AppIcon name="plus" size={15} />}
//               style={{ borderRadius: 'var(--token-semantic-radii-pill)' }}
//             >
//               Add Expense
//             </Button>
//           </div>
//         </div>
//       </section>

//       {/* 3 Bento Summary Cards */}
//       <div className="grid shrink-0 grid-cols-3 gap-2.5 sm:gap-3">
//         <GlassCard
//           variant={filterType === 'all' ? 'prominent' : 'medium'}
//           padding="sm"
//           interactive
//           onPress={() => setFilterType('all')}
//           className="flex flex-col items-center gap-1.5 text-center sm:flex-row sm:text-left sm:gap-3"
//         >
//           <div
//             aria-hidden="true"
//             className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border sm:h-9 sm:w-9"
//             style={{
//               backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
//               borderColor: 'var(--token-semantic-colors-border-subtle)',
//               color: 'var(--token-semantic-colors-interaction-primary-default)',
//             }}
//           >
//             <AppIcon name="wallet" size={16} />
//           </div>
//           <div className="min-w-0 flex-1">
//             <Typography variant="subtitle" weight="bold" color="textPrimary" truncate>
//               {formatCurrency(totalSpent, baseCurrency)}
//             </Typography>
//             <Typography variant="caption" color="textTertiary" truncate>
//               Total Spent
//             </Typography>
//           </div>
//         </GlassCard>

//         <GlassCard
//           variant={filterType === 'you_paid' ? 'prominent' : 'medium'}
//           padding="sm"
//           interactive
//           onPress={() => setFilterType('you_paid')}
//           className="flex flex-col items-center gap-1.5 text-center sm:flex-row sm:text-left sm:gap-3"
//         >
//           <div
//             aria-hidden="true"
//             className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border sm:h-9 sm:w-9"
//             style={{
//               backgroundColor: 'var(--token-semantic-colors-balance-owed-to-me-background)',
//               borderColor:
//                 'color-mix(in oklab, var(--token-semantic-colors-balance-owed-to-me) 28%, transparent)',
//               color: 'var(--token-semantic-colors-balance-owed-to-me-text)',
//             }}
//           >
//             <AppIcon name="users" size={16} />
//           </div>
//           <div className="min-w-0 flex-1">
//             <Typography
//               variant="subtitle"
//               weight="bold"
//               color="success"
//               truncate
//             >
//               {formatCurrency(balances?.totalLent ?? 0, baseCurrency)}
//             </Typography>
//             <Typography variant="caption" color="textTertiary" truncate>
//               You Lent
//             </Typography>
//           </div>
//         </GlassCard>

//         <GlassCard
//           variant={filterType === 'you_owe' ? 'prominent' : 'medium'}
//           padding="sm"
//           interactive
//           onPress={() => setFilterType('you_owe')}
//           className="flex flex-col items-center gap-1.5 text-center sm:flex-row sm:text-left sm:gap-3"
//         >
//           <div
//             aria-hidden="true"
//             className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border sm:h-9 sm:w-9"
//             style={{
//               backgroundColor: 'var(--token-semantic-colors-balance-i-owe-background)',
//               borderColor:
//                 'color-mix(in oklab, var(--token-semantic-colors-balance-i-owe) 28%, transparent)',
//               color: 'var(--token-semantic-colors-balance-i-owe-text)',
//             }}
//           >
//             <AppIcon name="trending-down" size={16} />
//           </div>
//           <div className="min-w-0 flex-1">
//             <Typography
//               variant="subtitle"
//               weight="bold"
//               color="danger"
//               truncate
//             >
//               {formatCurrency(balances?.totalOwed ?? 0, baseCurrency)}
//             </Typography>
//             <Typography variant="caption" color="textTertiary" truncate>
//               You Owe
//             </Typography>
//           </div>
//         </GlassCard>
//       </div>

//       {/* Search + Compact Filters & Sort */}
//       <div className="shrink-0 space-y-3">
//         <div className="grid grid-cols-1 items-center gap-2.5 lg:grid-cols-12">
//           <div className="lg:col-span-4">
//             <Input
//               placeholder="Search expenses by description, trip, or category..."
//               value={searchQuery}
//               onChangeText={setSearchQuery}
//               leftIcon={<AppIcon name="search" size={16} />}
//             />
//           </div>
//           <div className="lg:col-span-4">
//             <ScrollableTabs
//               tabs={FILTER_TABS}
//               activeKey={filterType}
//               onChange={setFilterType}
//               size="sm"
//               ariaLabel="Filter expenses"
//             />
//           </div>
//           <div className="flex flex-wrap items-center gap-2 lg:col-span-4 lg:flex-nowrap">
//             <select
//               aria-label="Filter expenses by date range"
//               value={datePreset}
//               onChange={(e) => setDatePreset(e.target.value as DatePreset)}
//               className="min-w-0 flex-1 rounded-xl border px-3 py-2 text-xs font-semibold"
//               style={{
//                 borderColor: 'var(--token-semantic-colors-border-default)',
//                 backgroundColor: 'var(--token-semantic-colors-surface-raised)',
//                 color: 'var(--token-semantic-colors-text-primary)',
//                 minHeight: 'var(--token-semantic-sizes-control-md)',
//               }}
//             >
//               {DATE_PRESETS.map((preset) => (
//                 <option key={preset.key} value={preset.key}>
//                   {preset.label}
//                 </option>
//               ))}
//             </select>
//             <select
//               aria-label="Sort expenses"
//               value={sortBy}
//               onChange={(e) => setSortBy(e.target.value as SortOption)}
//               className="min-w-0 flex-1 rounded-xl border px-3 py-2 text-xs font-semibold"
//               style={{
//                 borderColor: 'var(--token-semantic-colors-border-default)',
//                 backgroundColor: 'var(--token-semantic-colors-surface-raised)',
//                 color: 'var(--token-semantic-colors-text-primary)',
//                 minHeight: 'var(--token-semantic-sizes-control-md)',
//               }}
//             >
//               <option value="date_desc">Newest First</option>
//               <option value="amount_desc">Highest Amount</option>
//               <option value="amount_asc">Lowest Amount</option>
//             </select>
//             <ViewModeToggle
//               value={viewMode}
//               onChange={setViewMode}
//               ariaLabel="Switch expenses view"
//             />
//           </div>
//         </div>

//         {datePreset === 'custom' && (
//           <Card variant="outlined" padding="sm">
//             <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
//               <Input
//                 label="Start Date"
//                 type="date"
//                 value={customStartDate}
//                 onChangeText={setCustomStartDate}
//               />
//               <Input
//                 label="End Date"
//                 type="date"
//                 value={customEndDate}
//                 onChangeText={setCustomEndDate}
//               />
//             </div>
//           </Card>
//         )}
//       </div>

//       {/* Expense List */}
//       <div className="w-full min-w-0 lg:flex lg:min-h-0 lg:flex-1 lg:flex-col">
//         {isLoading ? (
//           <div className="space-y-3">
//             <Skeleton height={86} />
//             <Skeleton height={86} />
//             <Skeleton height={86} />
//           </div>
//         ) : isError ? (
//           <RetryErrorState
//             title="Unable to load expenses"
//             message={
//               error instanceof Error
//                 ? error.message
//                 : 'Check your connection and try again.'
//             }
//             onRetry={() => void refetch()}
//           />
//         ) : filteredExpenses.length === 0 ? (
//           <EmptyState
//             icon="receipt"
//             title="No expenses match these filters"
//             description="Try clearing a filter or create a new shared trip expense."
//             actionLabel="Add Expense"
//             onAction={() => router.push('/expenses/create')}
//             secondaryActionLabel={filterType !== 'all' || datePreset !== 'all' ? 'Reset Filters' : undefined}
//             onSecondaryAction={
//               filterType !== 'all' || datePreset !== 'all'
//                 ? () => {
//                     setFilterType('all');
//                     setDatePreset('all');
//                     setSearchQuery('');
//                   }
//                 : undefined
//             }
//           />
//         ) : viewMode === 'table' ? (
//           <Card
//             variant="outlined"
//             padding="none"
//             className="flex w-full flex-col overflow-hidden lg:min-h-0 lg:flex-1"
//           >
//             <Table containerClassName="border-0 rounded-none lg:flex-1 lg:min-h-0 lg:overflow-y-auto">
//               <TableHeader className="sticky top-0 z-10">
//                 <TableRow>
//                   <TableHead>Date</TableHead>
//                   <TableHead>Description</TableHead>
//                   <TableHead>Category</TableHead>
//                   <TableHead>Paid By</TableHead>
//                   <TableHead>Status</TableHead>
//                   <TableHead className="text-right">Amount</TableHead>
//                 </TableRow>
//               </TableHeader>
//               <TableBody>
//                 {filteredExpenses.map((exp, idx) => {
//                   const rowId = exp._id || exp.id || `exp-${idx}`;
//                   const payerId = getPayerId(exp);
//                   const isYouPaid = Boolean(payerId && identityIds.has(payerId));
//                   const rawPayer = getPayerName(exp);
//                   const payerLabel = isYouPaid
//                     ? 'You'
//                     : rawPayer && rawPayer !== payerId
//                       ? rawPayer
//                       : 'Member';
//                   const tripLabel = getTripLabel(exp);
//                   const categoryLabel = (exp.category || 'General')
//                     .replace(/[_-]+/g, ' ')
//                     .replace(/\b\w/g, (c) => c.toUpperCase());
//                   const currency = exp.localCurrency || exp.currency || baseCurrency;
//                   const amount = exp.amountLocal ?? exp.amountBase ?? exp.amount ?? 0;

//                   return (
//                     <TableRow
//                       key={rowId}
//                       onClick={() => setSelectedExpense(exp)}
//                       className="cursor-pointer hover:bg-black/[0.025]"
//                     >
//                       <TableCell className="whitespace-nowrap text-xs text-text-secondary">
//                         {exp.date ? formatDate(exp.date) : '—'}
//                       </TableCell>
//                       <TableCell className="max-w-[260px]">
//                         <Typography variant="bodySm" weight="semibold" color="textPrimary" truncate>
//                           {exp.title || exp.description || 'Expense'}
//                         </Typography>
//                         {tripLabel ? (
//                           <Typography variant="caption" color="textSecondary" truncate>
//                             {tripLabel}
//                           </Typography>
//                         ) : null}
//                       </TableCell>
//                       <TableCell className="whitespace-nowrap text-xs">
//                         <Badge variant="default" size="sm">
//                           {categoryLabel}
//                         </Badge>
//                       </TableCell>
//                       <TableCell className="whitespace-nowrap text-xs text-text-secondary">
//                         {payerLabel}
//                       </TableCell>
//                       <TableCell className="whitespace-nowrap">
//                         <Badge
//                           variant={exp.isSettled ? 'success' : 'warning'}
//                           size="sm"
//                         >
//                           {exp.isSettled ? 'Settled' : 'Unsettled'}
//                         </Badge>
//                       </TableCell>
//                       <TableCell className="whitespace-nowrap text-right font-bold tabular-nums">
//                         {formatCurrency(amount, currency)}
//                       </TableCell>
//                     </TableRow>
//                   );
//                 })}
//               </TableBody>
//             </Table>
//             <LedgerPaginationFooter
//               hasNextPage={Boolean(hasNextPage)}
//               isFetchingNextPage={isFetchingNextPage}
//               onLoadMore={() => void fetchNextPage()}
//               summaryLabel={paginationSummary}
//             />
//           </Card>
//         ) : (
//           <TripExpenseTimeline
//             expenses={filteredExpenses}
//             newestFirst
//             scrollFocusEffect
//             containerClassName="lg:flex-1 lg:min-h-0 lg:overflow-y-auto"
//             footerNote={paginationSummary}
//             hasNextPage={Boolean(hasNextPage)}
//             isFetchingNextPage={isFetchingNextPage}
//             onExpenseClick={setSelectedExpense}
//             onLoadMore={() => void fetchNextPage()}
//           />
//         )}
//       </div>

//       {/* Quick Expense Inspection Modal (mirrors native ExpenseDetailsModal) */}
//       <Modal
//         isOpen={Boolean(selectedExpense)}
//         onClose={() => setSelectedExpense(null)}
//         title={selectedExpense?.title || selectedExpense?.description || 'Expense Details'}
//         size="md"
//         footer={
//           <div className="flex justify-end gap-2">
//             <Button variant="outline" onClick={() => setSelectedExpense(null)}>
//               Close
//             </Button>
//             {selectedId && (
//               <Button
//                 variant="primary"
//                 onClick={() => {
//                   setSelectedExpense(null);
//                   router.push(`/expenses/${selectedId}`);
//                 }}
//               >
//                 Open Full Expense
//               </Button>
//             )}
//           </div>
//         }
//       >
//         {selectedExpense && (
//           <div className="space-y-4">
//             <div className="flex flex-wrap items-center justify-between gap-2">
//               <Typography variant="h2" weight="bold" color="textPrimary">
//                 {formatCurrency(
//                   selectedExpense.amountLocal ?? selectedExpense.amount,
//                   selectedExpense.localCurrency || selectedExpense.currency || baseCurrency,
//                 )}
//               </Typography>
//               <Badge
//                 variant={selectedExpense.isSettled ? 'success' : 'warning'}
//                 size="sm"
//               >
//                 {selectedExpense.isSettled ? 'SETTLED' : 'UNSETTLED'}
//               </Badge>
//             </div>

//             <div className="space-y-1 text-xs text-text-secondary">
//               <div>
//                 Paid by: <strong className="text-text-primary">{getPayerName(selectedExpense) || 'Member'}</strong>
//               </div>
//               {selectedExpense.date && (
//                 <div>Date: {formatDate(selectedExpense.date)}</div>
//               )}
//               {selectedExpense.category && (
//                 <div>Category: {selectedExpense.category}</div>
//               )}
//               {selectedExpense.notes && (
//                 <div>Notes: {selectedExpense.notes}</div>
//               )}
//             </div>

//             {Array.isArray(selectedExpense.splits) &&
//               selectedExpense.splits.length > 0 && (
//                 <div className="space-y-1.5 border-t pt-3" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
//                   <Typography variant="caption" weight="semibold" color="textSecondary">
//                     SPLIT BREAKDOWN ({selectedExpense.splits.length})
//                   </Typography>
//                   {selectedExpense.splits.map((s, idx) => (
//                     <div key={s.userId || idx} className="flex justify-between text-xs">
//                       <span className="text-text-primary">
//                         {getExpenseSplitPresentation(s, idx).name}
//                       </span>
//                       <span className="font-semibold tabular-nums">
//                         {formatCurrency(
//                           getExpenseSplitPresentation(s, idx).amount,
//                           selectedExpense.localCurrency ||
//                             selectedExpense.currency ||
//                             baseCurrency,
//                         )}
//                       </span>
//                     </div>
//                   ))}
//                 </div>
//               )}
//           </div>
//         )}
//       </Modal>
//     </div>
//   );
// }
