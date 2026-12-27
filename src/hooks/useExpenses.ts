import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { expensesApi, type ExpensesQueryParams } from '@/api/expenses';
import { useAuth } from '@/features/auth/AuthContext';
import { getActiveQueryScope, type QueryScope } from '@/lib/queryScope';
import { loadPublicTripAnalyticsForScope } from '@/lib/publicTripAnalytics';
import type { PaginatedResponse } from '@/api/client';
import { showToast } from '@/stores/toast.store';
import type { IExpense } from '@/types/expense.types';
import { queryKeys } from './queryKeys';

function getNextExpensePage(
  lastPage: PaginatedResponse<IExpense> | undefined,
): number | undefined {
  const p = lastPage?.pagination;
  if (!p) return undefined;
  const totalPages =
    p.totalPages ??
    p.pages ??
    (p.total && p.limit ? Math.ceil(p.total / p.limit) : 1);
  if (p.hasMore === true || p.page < totalPages) {
    return p.page + 1;
  }
  return undefined;
}

export function useStopExpenses(
  stopId: string,
  filters?: ExpensesQueryParams,
) {
  const normalizedFilters: ExpensesQueryParams = {
    limit: 50,
    ...filters,
  };
  return useQuery({
    queryKey: queryKeys.expenses.byStop(stopId, normalizedFilters),
    queryFn: async () => {
      const response = await expensesApi.getStopExpenses(
        stopId,
        normalizedFilters,
      );
      return response.data;
    },
    enabled: Boolean(stopId),
    staleTime: 45_000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  });
}

export function useInfiniteStopExpenses(
  stopId: string,
  filters?: ExpensesQueryParams,
) {
  return useInfiniteQuery({
    queryKey: [...queryKeys.expenses.byStop(stopId, filters), 'infinite'],
    queryFn: async ({ pageParam = 1 }) => {
      const response = await expensesApi.getStopExpenses(stopId, {
        ...filters,
        page: pageParam,
        limit: 30,
      });
      return response.data;
    },
    getNextPageParam: getNextExpensePage,
    initialPageParam: 1,
    enabled: Boolean(stopId),
    staleTime: 45_000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  });
}

export function useStopExpenseSummary(stopId: string) {
  return useQuery({
    queryKey: [...queryKeys.expenses.byStop(stopId), 'summary'],
    queryFn: async () => {
      const response = await expensesApi.getStopExpenseSummary(stopId);
      return response.data;
    },
    enabled: Boolean(stopId),
    staleTime: 45_000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  });
}

export function useTripExpenses(
  tripId: string,
  filters?: ExpensesQueryParams,
) {
  return useQuery({
    queryKey: queryKeys.expenses.byTrip(tripId, filters),
    queryFn: async () => {
      const response = await expensesApi.getTripExpenses(tripId, filters);
      return response.data;
    },
    enabled: Boolean(tripId),
    staleTime: 45_000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  });
}

export function useInfiniteTripExpenses(
  tripId: string,
  filters?: ExpensesQueryParams,
) {
  return useInfiniteQuery({
    queryKey: [...queryKeys.expenses.byTrip(tripId, filters), 'infinite'],
    queryFn: async ({ pageParam = 1 }) => {
      const response = await expensesApi.getTripExpenses(tripId, {
        ...filters,
        page: pageParam,
        limit: 30,
      });
      return response.data;
    },
    getNextPageParam: getNextExpensePage,
    initialPageParam: 1,
    enabled: Boolean(tripId),
    staleTime: 45_000,
    refetchOnWindowFocus: false,
    // Never display prior-trip financial rows as a new trip’s data.
  });
}

export function useMyExpenses(filters?: ExpensesQueryParams) {
  return useQuery({
    queryKey: queryKeys.expenses.mine(filters),
    queryFn: async () => {
      const response = await expensesApi.getMyExpenses(filters);
      return response.data;
    },
    staleTime: 45_000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  });
}

export function useInfiniteMyExpenses(filters?: ExpensesQueryParams) {
  return useInfiniteQuery({
    queryKey: [...queryKeys.expenses.mine(filters), 'infinite'],
    queryFn: async ({ pageParam = 1 }) => {
      const response = await expensesApi.getMyExpenses({
        ...filters,
        page: pageParam,
        limit: 30,
      });
      return response.data;
    },
    getNextPageParam: getNextExpensePage,
    initialPageParam: 1,
    staleTime: 45_000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  });
}

export function useExpense(expenseId: string) {
  const {isInitialized, isAuthenticated}=useAuth();
  return useQuery({
    queryKey: queryKeys.expenses.detail(expenseId),
    queryFn: async () => {
      const response = await expensesApi.getExpense(expenseId);
      return response.data?.expense ?? null;
    },
    enabled: isInitialized && isAuthenticated && Boolean(expenseId),
    staleTime: 45_000,
    refetchOnWindowFocus: true,
    // A previous expense's sensitive fields must never be a placeholder.
    retry: (count, error) => {
      const status = (error as {status?:number})?.status;
      return status !== 401 && status !== 403 && count < 2;
    },
  });
}

function invalidateExpenseRelations(
  queryClient: ReturnType<typeof useQueryClient>,
  tripId?: string,
  stopId?: string,
  expenseId?: string,
) {
  if (expenseId) {
    void queryClient.invalidateQueries({
      queryKey: queryKeys.expenses.detail(expenseId),
    });
  }
  if (stopId) {
    void queryClient.invalidateQueries({
      queryKey: ['expenses', 'stop', stopId],
    });
  }
  if (tripId) {
    void queryClient.invalidateQueries({
      queryKey: ['expenses', 'trip', tripId],
    });
    void queryClient.invalidateQueries({
      queryKey: queryKeys.trips.summary(tripId),
    });
    void queryClient.invalidateQueries({
      queryKey: queryKeys.trips.detail(tripId),
    });
    void queryClient.invalidateQueries({
      queryKey: queryKeys.settlements.detail(tripId),
    });
  }
  void queryClient.invalidateQueries({ queryKey: queryKeys.expenses.all });
  void queryClient.invalidateQueries({ queryKey: ['trips'] });
  void queryClient.invalidateQueries({ queryKey: ['balances'] });
  void queryClient.invalidateQueries({ queryKey: ['ledger'] });
  void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  void queryClient.invalidateQueries({ queryKey: ['notifications'] });
}

function matchesExpenseMutationScope(scope?:QueryScope):boolean {
  if(!scope)return true;
  const active=getActiveQueryScope();
  return scope.userId!=='anon'&&active.userId===scope.userId&&active.region===scope.region;
}

export function useCreateExpense() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ requestKey, requestScope, ...data }: Partial<IExpense> & Record<string, unknown> & { requestKey?: string; requestScope?:QueryScope }) => {
      if(!matchesExpenseMutationScope(requestScope))throw new Error('Account or region changed before saving the expense.');
      const response = await expensesApi.create(data, requestKey);
      if (!response.data?.expense) {
        throw new Error(response.message || 'Failed to create expense');
      }
      return response.data.expense;
    },
    onSuccess: (expense, variables) => {
      if(!matchesExpenseMutationScope(variables.requestScope))return;
      invalidateExpenseRelations(
        queryClient,
        expense.tripId || (variables.tripId as string | undefined),
        expense.stopId || (variables.stopId as string | undefined),
        expense._id,
      );
      showToast.success(
        'Expense Added! 💸',
        expense.title
          ? `"${expense.title}" added.`
          : 'Expense recorded successfully.',
      );
    },
    onError: (err,variables) => {
      if(!matchesExpenseMutationScope(variables.requestScope))return;
      showToast.fromError(err, 'Failed to Add Expense');
    },
  });
}

export function useUpdateExpense() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      expenseId,
      data,
      requestScope,
    }: {
      expenseId: string;
      data: Partial<IExpense> & Record<string, unknown>;
      tripId?: string;
      stopId?: string;
      requestScope?:QueryScope;
    }) => {
      if(!matchesExpenseMutationScope(requestScope))throw new Error('Account or region changed before updating the expense.');
      const response = await expensesApi.updateExpense(expenseId, data);
      return response.data?.expense;
    },
    onSuccess: (expense, variables) => {
      if(!matchesExpenseMutationScope(variables.requestScope))return;
      invalidateExpenseRelations(
        queryClient,
        expense?.tripId || variables.tripId || (variables.data.tripId as string | undefined),
        expense?.stopId || variables.stopId || (variables.data.stopId as string | undefined),
        expense?._id || variables.expenseId,
      );
      showToast.success(
        'Expense Updated',
        expense?.title
          ? `"${expense.title}" updated.`
          : 'Expense updated successfully.',
      );
    },
    onError: (err,variables) => {
      if(!matchesExpenseMutationScope(variables.requestScope))return;
      showToast.fromError(err, 'Failed to Update Expense');
    },
  });
}

export function useArchiveExpense() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (expenseId: string) => {
      await expensesApi.archiveExpense(expenseId);
      return expenseId;
    },
    onSuccess: (expenseId) => {
      invalidateExpenseRelations(queryClient, undefined, undefined, expenseId);
      showToast.info('Expense Archived', 'Moved to archived expenses.');
    },
    onError: (err) => {
      showToast.fromError(err, 'Failed to Archive Expense');
    },
  });
}

export function useUnarchiveExpense() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (expenseId: string) => {
      await expensesApi.unarchiveExpense(expenseId);
      return expenseId;
    },
    onSuccess: (expenseId) => {
      invalidateExpenseRelations(queryClient, undefined, undefined, expenseId);
      showToast.success('Expense Restored', 'The expense is active again.');
    },
    onError: (err) => {
      showToast.fromError(err, 'Failed to Restore Expense');
    },
  });
}

export function useDeleteExpensePermanent() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (expenseId: string) => {
      await expensesApi.deleteExpensePermanent(expenseId);
      return expenseId;
    },
    onSuccess: (expenseId) => {
      invalidateExpenseRelations(queryClient, undefined, undefined, expenseId);
      showToast.success(
        'Expense Deleted',
        'The expense has been permanently deleted.',
      );
    },
    onError: (err) => {
      showToast.fromError(err, 'Failed to Delete Expense');
    },
  });
}

export function useMarkSplitPaid() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      expenseId,
      userId,
      paymentId,
    }: {
      expenseId: string;
      userId: string;
      paymentId?: string;
    }) => {
      const response = await expensesApi.markSplitPaid(
        expenseId,
        userId,
        paymentId,
      );
      return response.data;
    },
    onSuccess: (data, { expenseId }) => {
      invalidateExpenseRelations(
        queryClient,
        data?.expense?.tripId,
        data?.expense?.stopId,
        expenseId,
      );
      showToast.success('Split Settled', 'Member split marked as paid.');
    },
  });
}

export function useTripAnalytics(tripId: string) {
  const { isInitialized, isAuthenticated } = useAuth();
  const scope = getActiveQueryScope();
  return useQuery({
    queryKey: queryKeys.expenses.byTripAnalytics(tripId),
    queryFn: ({signal}) => loadPublicTripAnalyticsForScope(scope, () => expensesApi.getTripAnalytics(tripId,signal)),
    enabled: isInitialized && isAuthenticated && scope.userId !== 'anon' && Boolean(tripId),
    staleTime: 45_000,
    refetchOnWindowFocus: true,
    retry: false,
    // Never borrow a financial summary from a different trip or account.
  });
}

export function useAddComment() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      expenseId,
      content,
    }: {
      expenseId: string;
      content: string;
    }) => {
      const response = await expensesApi.addComment(expenseId, content);
      return response.data;
    },
    onSuccess: (_data, { expenseId }) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.expenses.detail(expenseId),
      });
    },
  });
}

export function useDeleteComment() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      expenseId,
      commentId,
    }: {
      expenseId: string;
      commentId: string;
    }) => {
      const response = await expensesApi.deleteComment(expenseId, commentId);
      return response.data;
    },
    onSuccess: (_data, { expenseId }) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.expenses.detail(expenseId),
      });
    },
  });
}
