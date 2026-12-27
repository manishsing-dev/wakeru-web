import apiClient, { ApiResponse } from './client';
import {
  IPlan,
  IPlanInput,
  IUserEntitlements,
} from '@/types/subscription.types';
import { PlanSchema, validateContract } from './schemas';

export const subscriptionApi = {
  getPublicPlans: async (): Promise<ApiResponse<IPlan[]>> => {
    const res = await apiClient.get<ApiResponse<IPlan[]>>('/subscription/plans');
    const items = Array.isArray(res.data) ? res.data : [];
    return {
      ...res,
      data: items.map((plan) =>
        validateContract(PlanSchema, plan, 'GET /subscription/plans'),
      ) as unknown as IPlan[],
    };
  },

  getEntitlements: async (): Promise<ApiResponse<IUserEntitlements>> => {
    return apiClient.get('/subscription/entitlements');
  },

  createCheckout: async (
    _planKey: string,
    _billingInterval: 'month' | 'year' = 'month',
    _currency?: string,
    _options?: { successUrl?: string; cancelUrl?: string },
  ): Promise<
    ApiResponse<{
      sessionId: string;
      checkoutUrl: string;
      planKey: string;
      amount: number;
      currency: string;
      orderId?: string;
      keyId?: string;
      provider?: string;
    }>
  > => {
    throw Object.assign(new Error('Online subscription purchases are deferred.'), {
      code: 'SUBSCRIPTION_CHECKOUT_DEFERRED', statusCode: 503,
    });
  },

  simulatePurchase: async (
    _planKey: string,
  ): Promise<ApiResponse<IUserEntitlements>> => {
    throw Object.assign(new Error('Subscription simulation is disabled.'), {
      code: 'SUBSCRIPTION_SIMULATION_DISABLED', statusCode: 403,
    });
  },

  cancelSubscription: async (): Promise<ApiResponse<Record<string, unknown>>> => {
    return apiClient.post('/subscription/cancel');
  },

  adminListPlans: async (): Promise<ApiResponse<IPlan[]>> => {
    const res = await apiClient.get<ApiResponse<IPlan[]>>('/admin/plans');
    const items = Array.isArray(res.data) ? res.data : [];
    return {
      ...res,
      data: items.map((plan) =>
        validateContract(PlanSchema, plan, 'GET /admin/plans'),
      ) as unknown as IPlan[],
    };
  },

  adminGetPlan: async (id: string): Promise<ApiResponse<IPlan>> => {
    const res = await apiClient.get<ApiResponse<IPlan>>(`/admin/plans/${id}`);
    return {
      ...res,
      data: validateContract(
        PlanSchema,
        res.data,
        `GET /admin/plans/${id}`,
      ) as unknown as IPlan,
    };
  },

  adminCreatePlan: async (data: IPlanInput): Promise<ApiResponse<IPlan>> => {
    return apiClient.post('/admin/plans', data);
  },

  adminUpdatePlan: async (
    id: string,
    data: Partial<IPlanInput>,
  ): Promise<ApiResponse<IPlan>> => {
    return apiClient.patch(`/admin/plans/${id}`, data);
  },

  adminArchivePlan: async (
    id: string,
    reason?: string,
  ): Promise<ApiResponse<Record<string, unknown>>> => {
    return apiClient.post(`/admin/plans/${id}/archive`, { reason });
  },

  adminGetAuditLogs: async (
    limit = 25,
  ): Promise<ApiResponse<Array<Record<string, unknown>>>> => {
    return apiClient.get('/admin/plans/audit-logs', { params: { limit } });
  },
};
