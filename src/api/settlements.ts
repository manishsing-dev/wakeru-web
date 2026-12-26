import apiClient, { ApiResponse } from './client';
import {
  ISettlement,
  ISettlementSummary,
  ISettlementTransaction,
} from '@/types/settlement.types';
import { MySettlementsResponseSchema, validateContract } from './schemas';
import type { PayerReportBody } from '@/lib/settlementPayerReview';

export const settlementsApi = {
  getSettlement: async (
    tripId: string,
  ): Promise<
    ApiResponse<{ settlement: ISettlement; summary?: ISettlementSummary }>
  > => {
    return apiClient.get(`/settlements/trip/${tripId}`);
  },

  calculateSettlement: async (
    tripId: string,
  ): Promise<ApiResponse<{ settlement: ISettlement }>> => {
    return apiClient.post(`/settlements/trip/${tripId}/calculate`);
  },

  getPaymentLink: async (
    tripId: string,
    transactionId: string,
  ): Promise<
    ApiResponse<{ upiDeepLink: string; transactionId?:string; version?:number; claimId?:string|null; baseCurrency?:string; baseCurrencyExponent?:number; amountBase?:number; amountBaseMinor?:string }>
  > => {
    return apiClient.get(`/settlements/trip/${encodeURIComponent(tripId)}/transactions/${encodeURIComponent(transactionId)}/payment-link`);
  },

  confirmPayment: async (
    tripId: string,
    transactionId: string,
    claimId?: string,
  ): Promise<
    ApiResponse<{ settlement: ISettlement; isFullySettled: boolean }>
  > => {
    return apiClient.post(`/settlements/trip/${tripId}/confirm`, {
      transactionId,
      ...(claimId ? { claimId } : {}),
    });
  },

  confirmTransaction: async (
    tripId: string,
    transactionId: string,
    notes?: string,
    claimId?: string,
  ): Promise<
    ApiResponse<{ settlement: ISettlement; isFullySettled: boolean }>
  > => {
    return apiClient.post(
      `/settlements/trip/${tripId}/transactions/${transactionId}/confirm`,
      { notes, ...(claimId ? { claimId } : {}) },
    );
  },

  disputePayment: async (
    tripId: string,
    transactionId: string,
    reason: string,
  ): Promise<ApiResponse<{ settlement: ISettlement }>> => {
    return apiClient.post(`/settlements/trip/${tripId}/dispute`, {
      transactionId,
      reason,
    });
  },

  settleSingle: async (
    tripId: string,
    transactionId: string,
    body: PayerReportBody,
    idempotencyKey: string,
  ): Promise<
    ApiResponse<{ transaction: ISettlementTransaction; settlement: ISettlement; notificationStatus?: string }>
  > => {
    return apiClient.post(
      `/settlements/trip/${encodeURIComponent(tripId)}/transactions/${encodeURIComponent(transactionId)}/settle`,
      body,
      {idempotencyKey},
    );
  },

  rejectPayment: async (
    tripId: string,
    transactionId: string,
    reason: string,
    claimId?: string,
  ): Promise<ApiResponse<{ settlement: ISettlement }>> => {
    return apiClient.post(
      `/settlements/trip/${tripId}/transactions/${transactionId}/reject`,
      { reason, ...(claimId ? { claimId } : {}) },
    );
  },

  remindPayer: async (
    tripId: string,
    transactionId: string,
  ): Promise<ApiResponse<{ message: string }>> => {
    return apiClient.post(
      `/settlements/trip/${tripId}/transactions/${transactionId}/remind`,
    );
  },

  revertPayment: async (
    tripId: string,
    transactionId: string,
    review: { claimId:string|null;version:number;reason?:string },
    idempotencyKey:string,
  ): Promise<
    ApiResponse<{ transaction: ISettlementTransaction; settlement: ISettlement;closedClaimId:string|null }>
  > => {
    return apiClient.post(
      `/settlements/trip/${encodeURIComponent(tripId)}/transactions/${encodeURIComponent(transactionId)}/revert`,
      review,
      {idempotencyKey},
    );
  },

  settleAll: async (
    tripId: string,
  ): Promise<
    ApiResponse<{ settlement: ISettlement; isFullySettled: boolean }>
  > => {
    return apiClient.post(`/settlements/trip/${tripId}/settle-all`);
  },

  settleSelected: async (
    tripId: string,
    transactionIds: string[],
  ): Promise<
    ApiResponse<{ settlement: ISettlement; isFullySettled: boolean }>
  > => {
    return apiClient.post(`/settlements/trip/${tripId}/settle-selected`, {
      transactionIds,
    });
  },

  getMySettlements: async (): Promise<
    ApiResponse<{
      transactions?: ISettlementTransaction[];
      settlements?: ISettlement[];
      toReceive?: ISettlementTransaction[];
      toPay?: ISettlementTransaction[];
      summary?: Record<string, unknown>;
    }>
  > => {
    const res = await apiClient.get<ApiResponse<Record<string, unknown>>>('/settlements/mine');
    const validated = validateContract(
      MySettlementsResponseSchema,
      res.data ?? {},
      'GET /settlements/mine',
    );
    return {
      ...res,
      data: validated as {
        transactions?: ISettlementTransaction[];
        settlements?: ISettlement[];
        toReceive?: ISettlementTransaction[];
        toPay?: ISettlementTransaction[];
        summary?: Record<string, unknown>;
      },
    };
  },

  getSummary: async (
    tripId: string,
  ): Promise<ApiResponse<ISettlementSummary>> => {
    return apiClient.get(`/settlements/trip/${tripId}/summary`);
  },

  retryPayment: async (
    tripId: string,
    transactionId: string,
    body: Pick<PayerReportBody,'claimId'|'version'>,
    idempotencyKey: string,
  ): Promise<ApiResponse<{transaction: ISettlementTransaction; upiDeepLink?: string}>> => {
    return apiClient.post(`/settlements/trip/${encodeURIComponent(tripId)}/retry`, {
      transactionId,
      ...body,
    }, {idempotencyKey});
  },

  exportSettlement: async (
    tripId: string,
    format: 'json' | 'csv' = 'json',
  ): Promise<string> => {
    return apiClient.get<string>(`/settlements/trip/${encodeURIComponent(tripId)}/export`, {
      params: { format },
      responseType: 'text',
    });
  },

  getSettlementHistory: async (
    tripId: string,
  ): Promise<ApiResponse<Array<Record<string, unknown>>>> => {
    return apiClient.get(`/settlements/trip/${tripId}/history`);
  },
};
