import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { financeApi } from '@/api/finance';
import { APIError } from '@/api/client';
import type { Bill, Budget, Goal, Transaction } from '@/types/finance.types';

export const financeKeys = {
  all: ['finance'] as const,
  dashboard: (params?: Record<string, unknown>) =>
    [...financeKeys.all, 'dashboard', params] as const,
  analytics: (params?: Record<string, unknown>) =>
    [...financeKeys.all, 'analytics', params] as const,
  trends: (params?: Record<string, unknown>) =>
    [...financeKeys.all, 'trends', params] as const,
  transactions: (params?: Record<string, unknown>) =>
    [...financeKeys.all, 'transactions', params] as const,
  transaction: (id: string) => [...financeKeys.all, 'transaction', id] as const,
  budget: (params?: Record<string, unknown>) =>
    [...financeKeys.all, 'budget', params] as const,
  bills: (params?: Record<string, unknown>) =>
    [...financeKeys.all, 'bills', params] as const,
  goals: (params?: Record<string, unknown>) =>
    [...financeKeys.all, 'goals', params] as const,
  debt: ['debt'] as const,
  lending: (params?: Record<string, unknown>) =>
    [...financeKeys.all, 'lending', params] as const,
  lendingSummary: () => [...financeKeys.all, 'lending', 'summary'] as const,
  lendingDetail: (id: string) =>
    [...financeKeys.all, 'lending', 'detail', id] as const,
  categories: ['categories'] as const,
  tags: ['tags'] as const,
  monthlyReport: (month?: string) =>
    [...financeKeys.all, 'monthlyReport', month] as const,
  yearlyReport: (year?: string) =>
    [...financeKeys.all, 'yearlyReport', year] as const,
  streak: () => [...financeKeys.all, 'streak'] as const,
  overview: (month?: string) =>
    [...financeKeys.all, 'overview', month ?? 'current'] as const,
};

type FinanceExportParams = {
  startDate?: string;
  endDate?: string;
  format?: 'csv' | 'pdf' | 'excel';
  type?: 'income' | 'expense' | 'all';
};

function shouldRetryFinance(failureCount: number, error: Error): boolean {
  if (error instanceof APIError && (error.status === 401 || error.status === 404)) {
    return false;
  }
  return failureCount < 2;
}

export function useFinanceDashboard(params?: {
  month?: string;
  includeTripExpenses?: boolean;
  sections?: string;
}) {
  return useQuery({
    queryKey: financeKeys.dashboard(params),
    queryFn: async () => {
      const response = await financeApi.getDashboard(params);
      if (!response.data) throw new Error('No data in response');
      return response.data;
    },
    retry: shouldRetryFinance,
    staleTime: 1000 * 60 * 2,
  });
}

export function useFinanceBudgetSummary(params?: {
  month?: string;
  includeTripExpenses?: boolean;
}) {
  return useFinanceDashboard({ ...params, sections: 'budget,summary' });
}

export function useFinanceAnalytics(params?: {
  period?: 'week' | 'month' | 'quarter' | 'year' | 'all';
  startDate?: string;
  endDate?: string;
  category?: string;
  type?: 'income' | 'expense' | 'all';
  includeTripExpenses?: boolean;
}) {
  return useQuery({
    queryKey: financeKeys.analytics(params),
    queryFn: async () => {
      const response = await financeApi.getAnalytics(params);
      if (!response.data) throw new Error('No data in response');
      return response.data;
    },
    retry: shouldRetryFinance,
    staleTime: 1000 * 60 * 2,
  });
}

export function useSpendingTrends(params?: {
  months?: number;
  category?: string;
  includeTripExpenses?: boolean;
}) {
  return useQuery({
    queryKey: financeKeys.trends(params),
    queryFn: async () => {
      const response = await financeApi.getSpendingTrends(params);
      return response.data;
    },
    staleTime: 1000 * 60 * 5,
  });
}

export function useSyncTripExpenses() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (tripId?: string) => financeApi.syncTripExpenses(tripId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: financeKeys.all });
    },
  });
}

export function useSpendingStreak() {
  return useQuery({
    queryKey: financeKeys.streak(),
    queryFn: async () => {
      const response = await financeApi.getSpendingStreak();
      return response.data;
    },
    staleTime: 1000 * 60 * 5,
  });
}

type TransactionsQueryParams = Parameters<typeof financeApi.getTransactions>[0];

export function useInfiniteTransactions(params?: TransactionsQueryParams) {
  return useInfiniteQuery({
    queryKey: [...financeKeys.transactions(params), 'infinite'],
    queryFn: async ({ pageParam = 1 }) => {
      const response = await financeApi.getTransactions({
        ...params,
        page: pageParam,
        limit: params?.limit ?? 25,
      });
      return response.data;
    },
    initialPageParam: 1,
    getNextPageParam: (lastPage) => {
      const p = lastPage?.pagination;
      if (!p) return undefined;
      const totalPages =
        p.totalPages ??
        p.pages ??
        (p.total && p.limit ? Math.ceil(p.total / p.limit) : 1);
      if (p.hasMore === true || p.page < totalPages) return p.page + 1;
      return undefined;
    },
  });
}

export function useTransactions(params?: TransactionsQueryParams) {
  return useQuery({
    queryKey: financeKeys.transactions(params),
    queryFn: async () => {
      const response = await financeApi.getTransactions(params);
      return response.data;
    },
    staleTime: 1000 * 60,
  });
}

export function unwrapTransactionPayload(payload: unknown): Transaction | null {
  if (!payload || typeof payload !== 'object') return null;
  const record = payload as Record<string, unknown>;
  if (record.transaction && typeof record.transaction === 'object') {
    return record.transaction as Transaction;
  }
  if ('_id' in record || 'id' in record || 'amount' in record) {
    return record as unknown as Transaction;
  }
  return null;
}

export function useTransaction(id: string) {
  return useQuery({
    queryKey: financeKeys.transaction(id),
    queryFn: async () => {
      const response = await financeApi.getTransactionById(id);
      return unwrapTransactionPayload(response.data);
    },
    enabled: Boolean(id),
  });
}

export function useCreateTransaction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: financeApi.createTransaction,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: financeKeys.all });
    },
  });
}

export function useUpdateTransaction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      data,
    }: {
      id: string;
      data: Partial<Transaction> & Record<string, unknown>;
    }) => financeApi.updateTransaction(id, data),
    onSuccess: (_res, { id }) => {
      void queryClient.invalidateQueries({
        queryKey: financeKeys.transaction(id),
      });
      void queryClient.invalidateQueries({ queryKey: financeKeys.all });
    },
  });
}

export function useDeleteTransaction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, permanent }: { id: string; permanent?: boolean }) =>
      financeApi.deleteTransaction(id, permanent),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: financeKeys.all });
    },
  });
}

export function useRestoreTransaction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => financeApi.restoreTransaction(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: financeKeys.all });
    },
  });
}

export function useBulkDeleteTransactions() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ids: string[]) => financeApi.bulkDeleteTransactions(ids),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: financeKeys.all });
    },
  });
}

export function useBudget(params?: {
  month?: string;
  includeTripExpenses?: boolean;
}) {
  return useQuery({
    queryKey: financeKeys.budget(params),
    queryFn: async () => {
      const response = await financeApi.getBudget(params);
      const raw = response.data as
        | { budget?: Budget | null }
        | Budget
        | null
        | undefined;
      if (!raw) return null;
      return typeof raw === 'object' && 'budget' in raw ? (raw.budget ?? null) : (raw as Budget);
    },
    staleTime: 1000 * 60 * 2,
  });
}

export function useSetBudget() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: financeApi.setBudget,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: financeKeys.all });
    },
  });
}

export function useUpdateBudgetEntry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<Budget> }) =>
      financeApi.updateBudget(id, data),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: financeKeys.all });
    },
  });
}

export function useDeleteBudget() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => financeApi.deleteBudget(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: financeKeys.all });
    },
  });
}

export function useBudgetCategories(month: string) {
  // The endpoint accepts no month filter and always reports the current UTC month.
  return useQuery({
    queryKey: [...financeKeys.all, 'budgetCategories', month],
    enabled: month === new Date().toISOString().slice(0, 7),
    queryFn: async () => {
      const response = await financeApi.getBudgetCategories();
      return response.data || [];
    },
  });
}

type BillsQueryParams = Parameters<typeof financeApi.getBills>[0];

export function useBills(params?: BillsQueryParams) {
  return useQuery({
    queryKey: financeKeys.bills(params),
    queryFn: async () => {
      const response = await financeApi.getBills(params);
      return response.data?.bills || [];
    },
  });
}

export function useInfiniteBills(params?: BillsQueryParams) {
  return useInfiniteQuery({
    queryKey: [...financeKeys.bills(params), 'infinite'],
    queryFn: async ({ pageParam = 1 }) => {
      const response = await financeApi.getBills({
        ...params,
        page: pageParam,
        limit: params?.limit ?? 20,
      });
      return response.data;
    },
    initialPageParam: 1,
    getNextPageParam: (lastPage, allPages) => {
      const list = lastPage?.bills || [];
      if (list.length < (params?.limit ?? 20)) return undefined;
      return allPages.length + 1;
    },
  });
}

export function useBill(id: string) {
  return useQuery({
    queryKey: [...financeKeys.all, 'bill', id],
    queryFn: async () => {
      const response = await financeApi.getBillById(id);
      const raw = response.data as { bill?: Bill | null } | Bill | null | undefined;
      if (!raw) return null;
      return typeof raw === 'object' && 'bill' in raw ? (raw.bill ?? null) : (raw as Bill);
    },
    enabled: Boolean(id),
  });
}

export function useCreateBill() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: financeApi.createBill,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: financeKeys.all });
    },
  });
}

export function useUpdateBill() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<Bill> }) =>
      financeApi.updateBill(id, data),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: financeKeys.all });
    },
  });
}

export function usePayBill() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      data,
    }: {
      id: string;
      data?: { paidAmount?: number; date?: string };
    }) => financeApi.payBill(id, data),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: financeKeys.all });
    },
  });
}

export function useSkipBill() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => financeApi.skipBill(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: financeKeys.all });
    },
  });
}

export function useDeleteBill() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => financeApi.deleteBill(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: financeKeys.all });
    },
  });
}

export function useGoals(params?: {
  isCompleted?: boolean;
  category?: string;
}) {
  return useQuery({
    queryKey: financeKeys.goals(params),
    queryFn: async () => {
      const response = await financeApi.getGoals(params);
      const raw = response.data as
        | { goals?: Goal[] }
        | Goal[]
        | undefined;
      if (Array.isArray(raw)) return raw;
      return raw?.goals || [];
    },
  });
}

export function useGoal(id: string) {
  return useQuery({
    queryKey: [...financeKeys.all, 'goal', id],
    queryFn: async () => {
      const response = await financeApi.getGoalById(id);
      const raw = response.data as
        | { goal?: Goal | null }
        | Goal
        | null
        | undefined;
      if (!raw) return null;
      return typeof raw === 'object' && 'goal' in raw ? (raw.goal ?? null) : (raw as Goal);
    },
    enabled: Boolean(id),
  });
}

export function useCreateGoal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: financeApi.createGoal,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: financeKeys.all });
    },
  });
}

export function useUpdateGoal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<Goal> }) =>
      financeApi.updateGoal(id, data),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: financeKeys.all });
    },
  });
}

export function useContributeToGoal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      data,
    }: {
      id: string;
      data: { amount: number; date?: string };
    }) => financeApi.contributeToGoal(id, data),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: financeKeys.all });
    },
  });
}

export function useDeleteGoal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => financeApi.deleteGoal(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: financeKeys.all });
    },
  });
}

export function useDebtSummary(params?: { includeTrips?: boolean }) {
  return useQuery({
    queryKey: [...financeKeys.debt, 'summary', params],
    queryFn: async () => {
      const response = await financeApi.getDebtSummary(params);
      return response.data;
    },
  });
}

export function useDebtDetails(params?: {
  userId?: string;
  tripId?: string;
  status?: 'pending' | 'initiated' | 'confirmed' | 'disputed' | 'settled';
  includeTrips?: boolean;
}) {
  return useQuery({
    queryKey: [...financeKeys.debt, 'details', params],
    queryFn: async () => {
      const response = await financeApi.getDebtDetails(params);
      return response.data;
    },
  });
}

export function useCreateDebt() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: financeApi.createDebt,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: financeKeys.debt });
      void queryClient.invalidateQueries({ queryKey: financeKeys.all });
    },
  });
}

export function useSettleDebt() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (debtId: string) => financeApi.settleDebt(debtId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: financeKeys.debt });
      void queryClient.invalidateQueries({ queryKey: financeKeys.all });
    },
  });
}

export function useLendingList(params?: {
  type?: 'lent' | 'borrowed' | 'all';
  status?: 'pending' | 'partially_paid' | 'settled' | 'all';
  search?: string;
  personUserId?: string;
  page?: number;
  limit?: number;
}) {
  return useQuery({
    queryKey: financeKeys.lending(params),
    queryFn: async () => {
      const response = await financeApi.getLendingList(params);
      return response.data;
    },
  });
}

export function useLendingSummary() {
  return useQuery({
    queryKey: financeKeys.lendingSummary(),
    queryFn: async () => {
      const response = await financeApi.getLendingSummary();
      return response.data;
    },
  });
}

export function useLendingDetails(id: string | undefined) {
  return useQuery({
    queryKey: financeKeys.lendingDetail(id || ''),
    queryFn: async () => {
      if (!id) return null;
      const response = await financeApi.getLendingById(id);
      const raw = (response.data ?? null) as Record<string, unknown> | null;
      if (!raw) return null;
      const nested =
        raw.data && typeof raw.data === 'object' && !Array.isArray(raw.data)
          ? (raw.data as Record<string, unknown>)
          : raw;
      const record = (nested.record ?? nested.debt ?? nested) as Record<
        string,
        unknown
      >;
      return {
        ...nested,
        record,
        debt: (nested.debt ?? record) as Record<string, unknown>,
        repayments: Array.isArray(nested.repayments)
          ? nested.repayments
          : Array.isArray(nested.transactions)
            ? nested.transactions
            : Array.isArray((record as { repayments?: unknown[] }).repayments)
              ? ((record as { repayments: unknown[] }).repayments ?? [])
              : Array.isArray((record as { transactions?: unknown[] }).transactions)
                ? ((record as { transactions: unknown[] }).transactions ?? [])
                : [],
      };
    },
    enabled: Boolean(id),
  });
}

export function useCreateLending() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: financeApi.createLending,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: financeKeys.all });
    },
  });
}

export function useRecordRepayment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      data,
    }: {
      id: string;
      data: Parameters<typeof financeApi.recordRepayment>[1];
    }) => financeApi.recordRepayment(id, data),
    onSuccess: (_res, { id }) => {
      void queryClient.invalidateQueries({
        queryKey: financeKeys.lendingDetail(id),
      });
      void queryClient.invalidateQueries({ queryKey: financeKeys.all });
    },
  });
}

export function useFinanceCategories(params?: {
  type?: 'income' | 'expense';
}) {
  return useQuery({
    queryKey: [...financeKeys.categories, params],
    queryFn: async () => {
      const response = await financeApi.getCategories(params);
      return response.data || [];
    },
  });
}

export function useFinanceTags() {
  return useQuery({
    queryKey: financeKeys.tags,
    queryFn: async () => {
      const response = await financeApi.getTags();
      return response.data || [];
    },
  });
}

export function useExportTransactions() {
  return useMutation({
    mutationFn: (params?: FinanceExportParams) =>
      financeApi.exportTransactions(params),
  });
}

export function useMonthlyReport(month?: string) {
  return useQuery({
    queryKey: financeKeys.monthlyReport(month),
    queryFn: async () => {
      const response = await financeApi.getMonthlyReport(month);
      return response.data;
    },
  });
}

export function useYearlyReport(year?: string) {
  return useQuery({
    queryKey: financeKeys.yearlyReport(year),
    queryFn: async () => {
      const response = await financeApi.getYearlyReport(year);
      return response.data;
    },
  });
}

export function useFinanceOverview(month?: string) {
  return useQuery({
    queryKey: financeKeys.overview(month),
    queryFn: async () => {
      const response = await financeApi.getOverview(month);
      return response.data;
    },
    staleTime: 1000 * 60,
  });
}

export function useFinanceMutations() {
  const createTransaction = useCreateTransaction();
  const updateTransaction = useUpdateTransaction();
  const deleteTransaction = useDeleteTransaction();
  const restoreTransaction = useRestoreTransaction();
  const bulkDeleteTransactions = useBulkDeleteTransactions();
  const setBudget = useSetBudget();
  const updateBudget = useUpdateBudgetEntry();
  const deleteBudget = useDeleteBudget();
  const createBill = useCreateBill();
  const updateBill = useUpdateBill();
  const payBill = usePayBill();
  const skipBill = useSkipBill();
  const deleteBill = useDeleteBill();
  const createGoal = useCreateGoal();
  const updateGoal = useUpdateGoal();
  const contributeToGoal = useContributeToGoal();
  const deleteGoal = useDeleteGoal();
  const createLending = useCreateLending();
  const recordRepayment = useRecordRepayment();
  const syncTripExpenses = useSyncTripExpenses();

  return {
    createTransaction,
    updateTransaction,
    deleteTransaction,
    restoreTransaction,
    bulkDeleteTransactions,
    setBudget,
    updateBudget,
    deleteBudget,
    createBill,
    updateBill,
    payBill,
    skipBill,
    deleteBill,
    createGoal,
    updateGoal,
    contributeToGoal,
    deleteGoal,
    createLending,
    recordRepayment,
    syncTripExpenses,
  };
}
