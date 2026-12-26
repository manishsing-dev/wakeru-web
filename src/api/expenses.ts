import apiClient, { ApiResponse, PaginatedResponse } from './client';
import { IExpense } from '@/types/expense.types';

export interface ExpensesQueryParams {
  page?: number;
  limit?: number;
  category?: string;
  paidBy?: string;
  settled?: boolean;
  isSettled?: boolean | string;
  type?: string;
  sortBy?: string;
  search?: string;
  startDate?: string;
  endDate?: string;
  view?: 'summary' | 'full';
  [key: string]: string | number | boolean | undefined;
}

export const expensesApi = {
  create: async (
    data: Partial<IExpense> & Record<string, unknown>,
    idempotencyKey?: string,
  ): Promise<ApiResponse<{ expense: IExpense }>> => {
    return apiClient.post('/expenses', data, { idempotencyKey });
  },

  getStopExpenses: async (
    stopId: string,
    params?: ExpensesQueryParams,
  ): Promise<ApiResponse<PaginatedResponse<IExpense>>> => {
    return apiClient.get(`/expenses/stop/${stopId}`, { params });
  },

  getStopExpenseSummary: async (
    stopId: string,
  ): Promise<ApiResponse<Record<string, unknown>>> => {
    return apiClient.get(`/expenses/stop/${stopId}/summary`);
  },

  getTripExpenses: async (
    tripId: string,
    params?: ExpensesQueryParams,
  ): Promise<ApiResponse<PaginatedResponse<IExpense>>> => {
    return apiClient.get(`/expenses/trip/${tripId}`, { params });
  },

  getMyExpenses: async (
    params?: ExpensesQueryParams,
  ): Promise<ApiResponse<PaginatedResponse<IExpense>>> => {
    return apiClient.get('/expenses/mine', { params });
  },

  getExpense: async (
    expenseId: string,
  ): Promise<ApiResponse<{ expense: IExpense }>> => {
    return apiClient.get(`/expenses/${expenseId}`);
  },

  updateExpense: async (
    expenseId: string,
    data: Partial<IExpense> & Record<string, unknown>,
  ): Promise<ApiResponse<{ expense: IExpense }>> => {
    return apiClient.patch(`/expenses/${expenseId}`, data);
  },

  archiveExpense: async (expenseId: string): Promise<ApiResponse<void>> => {
    return apiClient.delete(`/expenses/${expenseId}`);
  },

  unarchiveExpense: async (expenseId: string): Promise<ApiResponse<void>> => {
    return apiClient.post(`/expenses/${expenseId}/unarchive`);
  },

  deleteExpensePermanent: async (
    expenseId: string,
  ): Promise<ApiResponse<void>> => {
    return apiClient.delete(`/expenses/${expenseId}/permanent`);
  },

  markSplitPaid: async (
    expenseId: string,
    userId: string,
    paymentId?: string,
  ): Promise<ApiResponse<{ expense: IExpense; isFullySettled: boolean }>> => {
    return apiClient.patch(`/expenses/${expenseId}/splits/${userId}/pay`, {
      paymentId,
    });
  },

  getTripAnalytics: async (
    tripId: string,
    signal?: AbortSignal,
  ): Promise<ApiResponse<Record<string, unknown>>> => {
    return apiClient.get(`/expenses/trip/${encodeURIComponent(tripId)}/analytics`, { signal });
  },

  addComment: async (
    expenseId: string,
    content: string,
  ): Promise<ApiResponse<Record<string, unknown>>> => {
    return apiClient.post(`/expenses/${expenseId}/comments`, { text: content });
  },

  deleteComment: async (
    expenseId: string,
    commentId: string,
  ): Promise<ApiResponse<Record<string, unknown>>> => {
    return apiClient.delete(`/expenses/${expenseId}/comments/${commentId}`);
  },

  listCorrectionRequests: async (
    expenseId: string,
  ): Promise<
    ApiResponse<{
      isLockedBySettlement: boolean;
      requests: Array<{
        requestId: string;
        expenseId: string;
        status: 'pending' | 'approved' | 'rejected';
        originalAmountLocal: number;
        proposedAmountLocal: number;
        deltaLocal: number;
        localCurrency: string;
        reason: string;
        requestedBy: string;
        requestedByName: string;
        requestedAt: string;
        requiredApprovers: string[];
        approvals: string[];
        adjustmentExpenseIds?: string[];
      }>;
      adjustments: Array<{
        _id: string;
        title: string;
        amountLocal: number;
        localCurrency: string;
        paidByName: string;
        createdAt: string;
      }>;
    }>
  > => {
    return apiClient.get(`/expenses/${expenseId}/correction-requests`);
  },

  createCorrectionRequest: async (
    expenseId: string,
    payload: { proposedAmountLocal: number; reason: string },
  ): Promise<ApiResponse<{ request: Record<string, unknown> }>> => {
    return apiClient.post(`/expenses/${expenseId}/correction-requests`, payload);
  },

  respondToCorrectionRequest: async (
    expenseId: string,
    requestId: string,
    decision: 'approve' | 'reject',
    note?: string,
  ): Promise<ApiResponse<{ request: Record<string, unknown> }>> => {
    return apiClient.post(
      `/expenses/${expenseId}/correction-requests/${requestId}/respond`,
      { decision, note },
    );
  },
};
