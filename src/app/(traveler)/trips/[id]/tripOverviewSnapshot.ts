import { formatShortDate } from '@/lib/formatters';
import type { PaginatedResponse } from '@/api/client';
import type { IExpense } from '@/types/expense.types';

export type OverviewDateRange = 'all' | 'recent';

export interface AnalyticsCategoryItem {
  _id?: string;
  category?: string;
  totalAmount?: number;
  totalBase?: number;
  total?: number;
  amount?: number;
}

export interface AnalyticsDayItem {
  _id?: string;
  date?: string;
  label?: string;
  totalAmount?: number;
  totalBase?: number;
  total?: number;
  amount?: number;
}

export interface TripAnalyticsSnapshot {
  overall?: {
    totalSpent?: number;
    expenseCount?: number;
  };
  byCategory?: AnalyticsCategoryItem[];
  dailyTrend?: AnalyticsDayItem[];
}

export interface CategoryTotal {
  category: string;
  amount: number;
}

export interface DailySpendPoint {
  label: string;
  value: number;
}

export interface OverviewReportSnapshot {
  totalSpent: number;
  visibleExpenses: IExpense[];
  visibleSpent: number;
  ledgerTotalDiffers: boolean;
  categoryTotals: CategoryTotal[];
  topCategory: CategoryTotal | undefined;
  topCategoryPercent: number;
  biggestExpense: IExpense | undefined;
  dailyTrend: DailySpendPoint[];
  isInitialLoading: boolean;
  isExpensesPending: boolean;
  hasConfirmedEmptyData: boolean;
}

export function expenseAmountInBase(expense: IExpense): number {
  return expense.amountBase ?? expense.convertedAmountBase ?? expense.amount ?? 0;
}

function dateOnly(value: string): string {
  return value.slice(0, 10);
}

export function getTripLengthDays(startDate: string, endDate: string): number {
  const start = new Date(`${dateOnly(startDate)}T00:00:00Z`);
  const end = new Date(`${dateOnly(endDate)}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 1;
  return Math.max(
    1,
    Math.floor((end.getTime() - start.getTime()) / 86_400_000) + 1,
  );
}

export function unwrapTripAnalytics(raw: unknown): TripAnalyticsSnapshot {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const obj = raw as Record<string, unknown>;
  if (
    obj.analytics &&
    typeof obj.analytics === 'object' &&
    !Array.isArray(obj.analytics)
  ) {
    return obj.analytics as TripAnalyticsSnapshot;
  }
  return obj as unknown as TripAnalyticsSnapshot;
}

/**
 * Computes one synchronized report snapshot across Budget, Top category,
 * Daily spend, Categories donut, and Activity timeline so initial direct load
 * never displays ₹51,800 spent alongside false "No expenses" breakdowns.
 */
/** Require positive evidence that every unfiltered expense row is loaded. */
export function hasCompleteOverviewExpensePages(pages: Array<PaginatedResponse<IExpense> | undefined> | undefined): boolean {
  if (!pages?.length) return false;
  const last = pages[pages.length - 1]?.pagination;
  const expected = last?.total ?? last?.totalCount;
  if (typeof expected !== 'number' || !Number.isInteger(expected) || expected < 0 || last?.hasMore === true) return false;
  const rows: IExpense[] = [];
  for (const [index, page] of pages.entries()) {
    const items = page?.expenses ?? page?.items;
    if (!page?.pagination || page.pagination.page !== index + 1 || !Array.isArray(items)) return false;
    if ((page.pagination.total ?? page.pagination.totalCount) !== expected) return false;
    rows.push(...items);
  }
  const ids = rows.map(row => row._id || row.id);
  return rows.length === expected && ids.every(Boolean) && new Set(ids).size === ids.length;
}

export function computeTripOverviewSnapshot(params: {
  tripTotalSpentBase?: number;
  tripStartDate: string;
  expenses: IExpense[];
  expensesComplete?: boolean;
  analyticsData: unknown;
  dateRange: OverviewDateRange;
  recentCutoffMs: number | null;
  expensesLoading: boolean;
  analyticsLoading: boolean;
  expensesError: boolean;
  analyticsError: boolean;
}): OverviewReportSnapshot {
  const analytics = unwrapTripAnalytics(params.analyticsData);
  const { expenses, dateRange, recentCutoffMs } = params;

  const expensesSum = expenses.reduce(
    (sum, expense) => sum + expenseAmountInBase(expense),
    0,
  );
  const useCompleteLedger = params.expensesComplete === true && !params.expensesError;
  // The server's total may use adjustment/effective-spend semantics. Don't replace
  // it with gross row sums; make a disagreement visible rather than assuming why.
  const totalSpent = params.tripTotalSpentBase ?? analytics.overall?.totalSpent ?? expensesSum;
  const ledgerTotalDiffers = useCompleteLedger && Math.abs(expensesSum - totalSpent) > 0.000001;

  const recentExpenses =
    recentCutoffMs === null
      ? []
      : expenses.filter((expense) => {
          if (!expense.date) return false;
          const expenseDate = new Date(expense.date);
          return (
            !Number.isNaN(expenseDate.getTime()) &&
            expenseDate.getTime() >= recentCutoffMs
          );
        });

  const visibleExpenses = dateRange === 'recent' ? recentExpenses : expenses;
  const visibleSpent =
    dateRange === 'recent'
      ? visibleExpenses.reduce(
          (sum, expense) => sum + expenseAmountInBase(expense),
          0,
        )
      : useCompleteLedger ? expensesSum : totalSpent;

  const apiCategories = (analytics.byCategory ?? [])
    .map((item) => ({
      category: item._id || item.category || 'other',
      amount:
        item.totalAmount ?? item.totalBase ?? item.total ?? item.amount ?? 0,
    }))
    .filter((item) => item.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  const allCategoryTotals: CategoryTotal[] = (() => {
    if (!useCompleteLedger && apiCategories.length > 0) {
      return apiCategories;
    }
    const totals = new Map<string, number>();
    for (const expense of expenses) {
      const category = expense.category || 'other';
      totals.set(
        category,
        (totals.get(category) ?? 0) + expenseAmountInBase(expense),
      );
    }
    return [...totals.entries()]
      .map(([category, amount]) => ({ category, amount }))
      .filter((item) => item.amount > 0)
      .sort((a, b) => b.amount - a.amount);
  })();

  const categoryTotals: CategoryTotal[] = (() => {
    if (dateRange === 'all') return allCategoryTotals;
    const totals = new Map<string, number>();
    for (const expense of visibleExpenses) {
      const category = expense.category || 'other';
      totals.set(
        category,
        (totals.get(category) ?? 0) + expenseAmountInBase(expense),
      );
    }
    return [...totals.entries()]
      .map(([category, amount]) => ({ category, amount }))
      .filter((item) => item.amount > 0)
      .sort((a, b) => b.amount - a.amount);
  })();

  const categoryTotalAmount = categoryTotals.reduce(
    (sum, item) => sum + item.amount,
    0,
  );
  const topCategory = categoryTotals[0];
  const topCategoryReferenceSpend =
    dateRange === 'recent'
      ? visibleSpent || categoryTotalAmount
      : (useCompleteLedger ? expensesSum : totalSpent) || categoryTotalAmount;
  const topCategoryPercent =
    topCategoryReferenceSpend > 0 && topCategory
      ? Math.round((topCategory.amount / topCategoryReferenceSpend) * 100)
      : 0;

  const biggestExpense = visibleExpenses.reduce<IExpense | undefined>(
    (largest, expense) =>
      !largest || expenseAmountInBase(expense) > expenseAmountInBase(largest)
        ? expense
        : largest,
    undefined,
  );

  const dailyTrend: DailySpendPoint[] = (() => {
    const apiDays = (analytics.dailyTrend ?? [])
      .slice(-7)
      .map((item, index) => ({
        label:
          item.label ||
          (item.date || item._id
            ? formatShortDate(item.date || item._id || '')
            : `D${index + 1}`),
        value:
          item.totalAmount ?? item.totalBase ?? item.total ?? item.amount ?? 0,
      }))
      .filter((item) => item.value > 0);
    if (dateRange === 'all' && !useCompleteLedger && apiDays.length > 0) {
      return apiDays;
    }

    const source = dateRange === 'recent' ? recentExpenses : expenses;
    const totals = new Map<string, number>();
    for (const expense of source) {
      if (!expense.date) continue;
      const date = dateOnly(expense.date);
      totals.set(date, (totals.get(date) ?? 0) + expenseAmountInBase(expense));
    }
    const tripStart = dateOnly(params.tripStartDate);
    return [...totals.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-7)
      .map(([date, value], index) => {
        const start = new Date(`${tripStart}T00:00:00Z`);
        const current = new Date(`${date}T00:00:00Z`);
        const day =
          Number.isNaN(start.getTime()) || Number.isNaN(current.getTime())
            ? index + 1
            : Math.floor((current.getTime() - start.getTime()) / 86_400_000) +
              1;
        return {
          label: formatShortDate(date) || `D${Math.max(day, 1)}`,
          value,
        };
      });
  })();

  const isExpensesPending = params.expensesLoading && expenses.length === 0;
  const isAnalyticsPending =
    params.analyticsLoading && !params.analyticsData && expenses.length === 0;
  const isInitialLoading = isExpensesPending || isAnalyticsPending;
  const hasConfirmedEmptyData =
    !isInitialLoading &&
    !params.expensesError &&
    !params.analyticsError &&
    visibleExpenses.length === 0 &&
    categoryTotals.length === 0;

  return {
    totalSpent,
    visibleExpenses,
    visibleSpent,
    ledgerTotalDiffers,
    categoryTotals,
    topCategory,
    topCategoryPercent,
    biggestExpense,
    dailyTrend,
    isInitialLoading,
    isExpensesPending,
    hasConfirmedEmptyData,
  };
}
