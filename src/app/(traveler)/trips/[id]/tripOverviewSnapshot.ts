import { formatShortDate } from '@/lib/formatters';
import type { PaginatedResponse } from '@/api/client';
import type { IExpense } from '@/types/expense.types';

export type OverviewDateRange = 'all' | 'recent';

export interface CategoryTotal {
  category: string;
  amount: number;
}

export interface DailySpendPoint {
  label: string;
  value: number;
}

export interface OverviewReportSnapshot {
  totalSpent: number | null;
  visibleExpenses: IExpense[];
  visibleSpent: number | null;
  coverage: 'ready' | 'loading' | 'incomplete' | 'unavailable';
  activityVerified: boolean;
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

export function validOverviewCurrency(value: unknown): string | null {
  return typeof value === 'string' && /^[A-Z]{3}$/.test(value) ? value : null;
}

function finiteAmount(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** Only persisted, explicitly denominated base amounts or known same-source money. */
export function expenseAmountInBase(expense: IExpense, tripBaseCurrency: string | null): number | null {
  if (!tripBaseCurrency) return null;
  if (validOverviewCurrency(expense.baseCurrency) === tripBaseCurrency) {
    const amount = finiteAmount(expense.amountBase) ?? finiteAmount(expense.convertedAmountBase);
    if (amount !== null) return amount;
  }
  const source = validOverviewCurrency(expense.localCurrency ?? expense.currency);
  return source === tripBaseCurrency
    ? finiteAmount(expense.amountLocal) ?? finiteAmount(expense.amount)
    : null;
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

/** Require positive evidence that every unfiltered expense row is loaded. */
export function hasCompleteOverviewExpensePages(pages: Array<PaginatedResponse<IExpense> | undefined> | undefined, expectedTripId?: string): boolean {
  if (!pages?.length) return false;
  const last = pages[pages.length - 1]?.pagination;
  const expected = last?.total ?? last?.totalCount;
  if (typeof expected !== 'number' || !Number.isInteger(expected) || expected < 0 || last?.hasMore === true) return false;
  const terminalPages = last?.totalPages ?? last?.pages;
  if (terminalPages !== undefined && terminalPages !== pages.length &&
    !(expected === 0 && pages.length === 1 && terminalPages === 0)) return false;
  const rows: IExpense[] = [];
  for (const [index, page] of pages.entries()) {
    const items = page?.expenses ?? page?.items;
    if (!page?.pagination || page.pagination.page !== index + 1 || !Array.isArray(items)) return false;
    if ((page.pagination.total ?? page.pagination.totalCount) !== expected) return false;
    rows.push(...items);
  }
  const ids = rows.map(row => row._id || row.id);
  return rows.length === expected && ids.every(Boolean) && new Set(ids).size === ids.length &&
    (!expectedTripId || rows.every(row => row.tripId === expectedTripId));
}

/**
 * One current, count-verified snapshot of expenses visible to the authorized user.
 * Public analytics omit private rows and historically lack denomination metadata;
 * they cannot stand in for this ledger, even while pages are loading.
 * The separately reported trip budget total may follow other spend semantics.
 */
export function computeTripOverviewSnapshot(params: {
  tripId?: string;
  tripTotalSpentBase?: number;
  tripBaseCurrency?: string;
  tripStartDate: string;
  expenses: IExpense[];
  expensesComplete?: boolean;
  expensesFetching?: boolean;
  dateRange: OverviewDateRange;
  recentCutoffMs: number | null;
  expensesLoading: boolean;
  expensesError: boolean;
}): OverviewReportSnapshot {
  const baseCurrency = validOverviewCurrency(params.tripBaseCurrency);
  const totalSpent = baseCurrency ? finiteAmount(params.tripTotalSpentBase) : null;
  const { expenses, dateRange, recentCutoffMs } = params;
  const isExpensesPending = params.expensesLoading || params.expensesFetching === true;
  const currentRows = isExpensesPending || params.expensesError ? [] : expenses.filter(row => row.isArchived !== true && (!params.tripId || row.tripId === params.tripId));
  const validDate = (expense: IExpense): boolean => Boolean(expense.date && Number.isFinite(Date.parse(expense.date)));
  const visibleExpenses = dateRange === 'recent'
    ? currentRows.filter(expense => recentCutoffMs !== null && validDate(expense) && Date.parse(expense.date) >= recentCutoffMs)
    : currentRows;
  const complete = params.expensesComplete === true && currentRows.length === expenses.length && currentRows.every(row => row.isArchived !== true);
  const visibleAmounts = visibleExpenses.map(expense => expenseAmountInBase(expense, baseCurrency));
  const datesKnown = currentRows.every(validDate) && (dateRange === 'all' || recentCutoffMs !== null);
  const activityVerified = !isExpensesPending && !params.expensesError && complete && datesKnown;
  const coverage: OverviewReportSnapshot['coverage'] = isExpensesPending
    ? 'loading'
    : params.expensesError
      ? 'unavailable'
      : !complete
        ? 'incomplete'
        : !baseCurrency || !datesKnown || visibleAmounts.some(amount => amount === null)
          ? 'unavailable'
          : 'ready';
  const visibleSpent = coverage === 'ready'
    ? visibleAmounts.reduce<number>((sum, amount) => sum + (amount as number), 0)
    : null;
  const allAmounts = currentRows.map(expense => expenseAmountInBase(expense, baseCurrency));
  const ledgerSum = complete && !isExpensesPending && !params.expensesError && allAmounts.every(amount => amount !== null)
    ? allAmounts.reduce<number>((sum, amount) => sum + (amount as number), 0)
    : null;
  const ledgerTotalDiffers = ledgerSum !== null && totalSpent !== null && Math.abs(ledgerSum - totalSpent) > 0.000001;
  const categories = new Map<string, number>();
  const daily = new Map<string, number>();
  let biggestExpense: IExpense | undefined;
  let biggestAmount: number | undefined;
  if (coverage === 'ready') {
    for (const [index, expense] of visibleExpenses.entries()) {
      const amount = visibleAmounts[index] as number;
      const category = expense.category || 'other';
      categories.set(category, (categories.get(category) ?? 0) + amount);
      const date = dateOnly(expense.date);
      daily.set(date, (daily.get(date) ?? 0) + amount);
      if (biggestAmount === undefined || amount > biggestAmount) {
        biggestAmount = amount;
        biggestExpense = expense;
      }
    }
  }
  const categoryTotals = [...categories.entries()]
    .map(([category, amount]) => ({ category, amount }))
    .filter(item => item.amount > 0)
    .sort((a,b) => b.amount - a.amount);
  const topCategory = categoryTotals[0];
  const topCategoryPercent = visibleSpent !== null && visibleSpent > 0 && topCategory
    ? Math.round(topCategory.amount / visibleSpent * 100) : 0;
  const dailyTrend = [...daily.entries()]
    .sort(([a],[b]) => a.localeCompare(b))
    .slice(-7)
    .map(([date,value],index) => {
      const start = Date.parse(dateOnly(params.tripStartDate) + 'T00:00:00Z');
      const current = Date.parse(date + 'T00:00:00Z');
      const day = Number.isFinite(start) && Number.isFinite(current)
        ? Math.floor((current-start)/86_400_000)+1 : index+1;
      return { label: formatShortDate(date) || `D${Math.max(day,1)}`, value };
    });
  return {
    totalSpent, visibleExpenses, visibleSpent, coverage, activityVerified, ledgerTotalDiffers,
    categoryTotals, topCategory, topCategoryPercent, biggestExpense, dailyTrend,
    isInitialLoading: isExpensesPending, isExpensesPending,
    hasConfirmedEmptyData: coverage === 'ready' && visibleExpenses.length === 0,
  };
}
