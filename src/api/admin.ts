import apiClient, { fetchClient, type RegionCode } from './client';
import {
  AdminOverviewSchema,
  PlatformFlagsSchema,
  RegionLaunchConfigSchema,
  validateContract,
} from './schemas';
import type {
  AuditLog,
  BookingRequest,
  Business,
  BusinessMedia,
  Campaign,
  DemandInsight,
  PlatformFlags,
  RegionLaunchConfig,
  Reservation,
  VendorProfile,
  AdminServiceQueueItem,
  AdminPayoutAccountRecord,
  AdminPayoutBatchRecord,
  VendorInvoice,
  SupportTicket,
  SupportTicketMessage,
} from '@/types/local.types';

function unwrap<T>(res: { data?: T } | T): T {
  if (res && typeof res === 'object' && 'data' in res && res.data !== undefined) {
    return res.data;
  }
  return res as T;
}

export interface AdminPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasMore?: boolean;
}

export interface AdminListParams {
  page?: number;
  limit?: number;
  status?: string;
  search?: string;
  view?: 'summary' | 'full';
  fields?: string;
  signal?: AbortSignal;
  regionCode?: RegionCode;
}

export const localAdminApi = {
  getOverview: async (signal?: AbortSignal) => {
    const res = await apiClient.get<{ success: boolean; data: Record<string, unknown> }>(
      '/admin/overview',
      signal ? { signal } : undefined,
    );
    return {
      ...res,
      data: validateContract(AdminOverviewSchema, res.data ?? {}, 'GET /admin/overview'),
    };
  },

  getBusinesses: (
    pageOrParams: number | AdminListParams = 1,
    status?: string,
  ) => {
    const opts: AdminListParams =
      typeof pageOrParams === 'number'
        ? { page: pageOrParams, status, limit: 20, view: 'summary' }
        : { page: 1, limit: 20, view: 'summary', ...pageOrParams };
    return apiClient.get<{
      success: boolean;
      data: Business[];
      pagination?: AdminPagination;
    }>('/admin/businesses', {
      params: {
        page: opts.page,
        limit: opts.limit,
        view: opts.view,
        ...(opts.status && opts.status !== 'ALL' ? { status: opts.status } : {}),
        ...(opts.search ? { search: opts.search } : {}),
        ...(opts.fields ? { fields: opts.fields } : {}),
      },
      ...(opts.signal ? { signal: opts.signal } : {}),
      regionCode: opts.regionCode,
    });
  },

  getBusinessById: (id: string, options?: { view?: 'summary' | 'full'; signal?: AbortSignal; regionCode?: RegionCode }) =>
    apiClient.get<{ success: boolean; data: Business }>(
      `/admin/businesses/${id}`,
      {
        ...(options?.view ? { params: { view: options.view } } : {}),
        ...(options?.signal ? { signal: options.signal } : {}),
        regionCode: options?.regionCode,
      },
    ),

  getBusinessSection: <T = Record<string, unknown>>(
    id: string,
    section: 'media' | 'services' | 'offers' | 'verifications' | 'campaigns',
    params?: { page?: number; limit?: number; signal?: AbortSignal; regionCode?: RegionCode },
  ) =>
    apiClient.get<{ success: boolean; data: T[]; pagination?: AdminPagination }>(
      `/admin/businesses/${id}/${section}`,
      {
        params: { page: params?.page ?? 1, limit: params?.limit ?? 20 },
        ...(params?.signal ? { signal: params.signal } : {}),
        regionCode: params?.regionCode,
      },
    ),

  verifyBusiness: (
    id: string,
    verificationStatus: 'VERIFIED' | 'REJECTED' | 'REVOKED' | string,
    rejectionReason?: string,
  ) => {
    const upper = String(verificationStatus).toUpperCase();
    const isApproved =
      upper === 'VERIFIED' || upper === 'APPROVE' || upper === 'APPROVED';
    const normalizedStatus: 'VERIFIED' | 'REJECTED' | 'REVOKED' = isApproved
      ? 'VERIFIED'
      : upper === 'REVOKED'
        ? 'REVOKED'
        : 'REJECTED';

    return apiClient.patch<{ success: boolean; data: Business }>(
      `/admin/businesses/${id}/verify`,
      {
        verificationStatus: normalizedStatus,
        status: isApproved ? 'approved' : 'rejected',
        action: isApproved ? 'approve' : 'reject',
        rejectionReason:
          rejectionReason ||
          (!isApproved
            ? 'Listing details do not meet marketplace verification requirements.'
            : undefined),
      },
    );
  },

  reviewVerification: (
    verificationId: string,
    payload: {
      action: 'verify' | 'reject' | 'suspend';
      reason?: string;
      phoneVerified?: boolean;
      locationVerified?: boolean;
      documentsVerified?: boolean;
      documentDecisions?: Array<{
        documentId: string;
        status: 'verified' | 'rejected';
        rejectionNote?: string;
      }>;
    },
    regionCode?: RegionCode,
  ) =>
    fetchClient<Record<string, unknown>>(
      `/admin/verifications/${verificationId}/review`,
      {
        method: 'POST',
        body: payload,
        regionCode, skipRetry: true, skipAuthRefresh: true,
      },
    ),

  reviewVerificationDocument: (
    documentId: string,
    data: { status: 'verified' | 'rejected'; rejectionNote?: string },
    regionCode?: RegionCode,
  ) =>
    apiClient.patch<{ success: boolean; data: Record<string, unknown> }>(
      `/admin/verifications/documents/${documentId}/review`,
      data,
      { regionCode, skipRetry: true, skipAuthRefresh: true },
    ),

  getVerificationDocumentSignedUrl: (documentId: string, regionCode?: RegionCode) =>
    apiClient.get<{
      success: boolean;
      data: { signedUrl: string; expiresAt: string; isPrivate: boolean };
    }>(`/admin/verifications/documents/${documentId}/signed-url`, { regionCode, skipRetry: true, skipAuthRefresh: true }),

  getMediaQueue: (params?: { page?: number; limit?: number; status?: string; view?: 'summary' | 'full'; signal?: AbortSignal }) =>
    apiClient.get<{ success: boolean; data: BusinessMedia[]; pagination?: AdminPagination }>('/admin/media', {
      params: {
        page: params?.page ?? 1,
        limit: params?.limit ?? 20,
        view: params?.view ?? 'summary',
        ...(params?.status ? { status: params.status } : {}),
      },
      ...(params?.signal ? { signal: params.signal } : {}),
    }),

  getServicesQueue: (params?: {
    page?: number;
    limit?: number;
    status?: string;
    businessId?: string;
    search?: string;
    signal?: AbortSignal;
  }) =>
    apiClient.get<{
      success: boolean;
      data: AdminServiceQueueItem[];
      pagination?: AdminPagination;
    }>('/admin/services', {
      params: {
        page: params?.page ?? 1,
        limit: params?.limit ?? 20,
        ...(params?.status ? { status: params.status } : {}),
        ...(params?.businessId ? { businessId: params.businessId } : {}),
        ...(params?.search ? { search: params.search } : {}),
      },
      ...(params?.signal ? { signal: params.signal } : {}),
    }),

  reviewService: (
    serviceId: string,
    action: 'approve' | 'reject',
    reason?: string,
  ) =>
    apiClient.patch<{ success: boolean; data: AdminServiceQueueItem }>(
      `/admin/services/${serviceId}/review`,
      {
        action,
        ...(reason ? { reason } : {}),
      },
    ),

  reviewMedia: (
    id: string,
    moderationStatus: 'APPROVED' | 'REJECTED' | 'HIDDEN' | string,
    reason?: string,
    expectedStatus?: 'PENDING'|'APPROVED'|'REJECTED'|'HIDDEN',
  ) => {
    const upper = String(moderationStatus).toUpperCase();
    const action =
      upper === 'APPROVED' || upper === 'APPROVE'
        ? 'approve'
        : upper === 'HIDDEN'
          ? 'hide'
          : 'reject';
    if(!['APPROVED','APPROVE','REJECTED','REJECT','HIDDEN'].includes(upper))throw new Error('Invalid moderation decision');
    return apiClient.post<{ success: boolean }>(`/admin/media/${id}/review`, {
      action,
      ...(expectedStatus?{expectedStatus}:{}),
      ...(reason?.trim()?{reason:reason.trim()}:action!=='approve'?{reason:'Media violates content guidelines.'}:{}),
    },{skipRetry:true});

  },

  getReviewReports: (
    statusOrParams: string | { status?: string; page?: number; limit?: number; signal?: AbortSignal } = 'pending',
  ) => {
    const isObject = typeof statusOrParams === 'object' && statusOrParams !== null;
    const rawStatus = isObject ? statusOrParams.status ?? 'pending' : statusOrParams;
    return apiClient.get<{ success: boolean; data: Array<Record<string, unknown>>; pagination?: AdminPagination }>(
      '/admin/reviews/reports',
      {
        params: {
          ...(rawStatus && rawStatus !== 'ALL' ? { status: rawStatus.toLowerCase() } : rawStatus === 'ALL' ? { status: 'ALL' } : {}),
          ...(isObject && statusOrParams.page !== undefined ? { page: statusOrParams.page } : {}),
          ...(isObject && statusOrParams.limit !== undefined ? { limit: statusOrParams.limit } : {}),
        },
        ...(isObject && statusOrParams.signal ? { signal: statusOrParams.signal } : {}),
      },
    );
  },

  dismissReviewReport: (reportId: string) =>
    apiClient.patch<{ success: boolean }>(
      `/admin/reviews/reports/${reportId}/dismiss`,
    ),

  deleteReview: (reviewId: string) =>
    apiClient.delete<{ success: boolean }>(`/admin/reviews/${reviewId}`),

  getVendors: (pageOrParams: number | AdminListParams = 1) => {
    const opts: AdminListParams =
      typeof pageOrParams === 'number'
        ? { page: pageOrParams, limit: 20 }
        : { page: 1, limit: 20, ...pageOrParams };
    return apiClient.get<{
      success: boolean;
      data: VendorProfile[];
      pagination?: AdminPagination;
    }>('/admin/vendors', {
      params: {
        page: opts.page,
        limit: opts.limit,
        ...(opts.status && opts.status !== 'ALL' ? { status: opts.status } : {}),
        ...(opts.search ? { search: opts.search } : {}),
      },
      ...(opts.signal ? { signal: opts.signal } : {}),
    });
  },

  suspendVendor: (id: string, reason?: string) =>
    apiClient.patch<{
      success: boolean;
      data?: {
        cascadedBusinessesCount?: number;
        activeReservationsCount?: number;
      };
    }>(`/admin/vendors/${id}/suspend`, {
      action: 'suspend',
      ...(reason?.trim() ? { reason: reason.trim() } : {}),
    }),

  reinstateVendor: (id: string, reason?: string) =>
    apiClient.patch<{
      success: boolean;
      data?: { restoredBusinessesCount?: number };
    }>(`/admin/vendors/${id}/reinstate`, {
      action: 'reinstate',
      ...(reason?.trim() ? { reason: reason.trim() } : {}),
    }),

  getBookingQueue: (pageOrParams: number | AdminListParams = 1, limit = 20) => {
    const opts: AdminListParams =
      typeof pageOrParams === 'number'
        ? { page: pageOrParams, limit: Math.min(50, limit), view: 'summary' }
        : { page: 1, limit: 20, view: 'summary', ...pageOrParams };
    return apiClient.get<{
      success: boolean;
      data: BookingRequest[];
      pagination?: AdminPagination;
    }>(
      '/admin/booking-requests',
      {
        params: {
          page: opts.page,
          limit: opts.limit,
          view: opts.view,
          ...(opts.status && opts.status !== 'ALL' ? { status: opts.status } : {}),
          ...(opts.search ? { search: opts.search } : {}),
        },
        ...(opts.signal ? { signal: opts.signal } : {}),
      },
    );
  },

  getBookingById: (id: string, signal?: AbortSignal) =>
    apiClient.get<{ success: boolean; data: BookingRequest }>(
      `/admin/booking-requests/${id}`,
      signal ? { signal } : undefined,
    ),

  getReservations: (pageOrParams: number | AdminListParams = 1) => {
    const opts: AdminListParams =
      typeof pageOrParams === 'number'
        ? { page: pageOrParams, limit: 20, view: 'summary' }
        : { page: 1, limit: 20, view: 'summary', ...pageOrParams };
    return apiClient.get<{ success: boolean; data: Reservation[]; pagination?: AdminPagination }>(
      '/admin/reservations',
      {
        params: {
          page: opts.page,
          limit: opts.limit,
          view: opts.view,
          ...(opts.status && opts.status !== 'ALL' ? { status: opts.status } : {}),
          ...(opts.search ? { search: opts.search } : {}),
        },
        ...(opts.signal ? { signal: opts.signal } : {}),
      },
    );
  },

  getReservationById: (id: string, signal?: AbortSignal) =>
    apiClient.get<{ success: boolean; data: Reservation }>(
      `/admin/reservations/${id}`,
      signal ? { signal } : undefined,
    ),

  getCampaigns: (pageOrParams: number | AdminListParams = 1) => {
    const opts: AdminListParams =
      typeof pageOrParams === 'number'
        ? { page: pageOrParams, limit: 20, view: 'summary' }
        : { page: 1, limit: 20, view: 'summary', ...pageOrParams };
    return apiClient.get<{ success: boolean; data: Campaign[]; pagination?: AdminPagination }>(
      '/admin/campaigns',
      {
        params: {
          page: opts.page,
          limit: opts.limit,
          view: opts.view,
          ...(opts.status && opts.status !== 'ALL' ? { status: opts.status } : {}),
          ...(opts.search ? { search: opts.search } : {}),
        },
        ...(opts.signal ? { signal: opts.signal } : {}),
      },
    );
  },

  getReviewDetail: (reviewId: string) =>
    apiClient.get<{
      success: boolean;
      data: {
        id: string;
        rating?: number;
        title?: string;
        comment?: string;
        status?: string;
        createdAt?: string;
        business?: { id: string; businessName: string };
        reports?: Array<{
          id: string;
          reason?: string;
          status?: string;
          createdAt?: string;
        }>;
      };
    }>(`/admin/reviews/${reviewId}`),

  reviewCampaign: (
    id: string,
    status: 'active' | 'rejected' | string,
    reason?: string,
  ) => {
    const upper = String(status).toUpperCase();
    const action =
      upper === 'ACTIVE' || upper === 'APPROVE' || upper === 'APPROVED'
        ? 'approve'
        : 'reject';
    return apiClient.post<{ success: boolean }>(
      `/admin/campaigns/${id}/review`,
      {
        action,
        status: action === 'approve' ? 'active' : 'rejected',
        reason:
          reason ||
          (action !== 'approve'
            ? 'Campaign violates advertising guidelines.'
            : undefined),
      },
    );
  },

  getAuditLogs: (pageOrParams: number | { page?: number; limit?: number; action?: string; search?: string; signal?: AbortSignal } = 1) => {
    const opts =
      typeof pageOrParams === 'number'
        ? { page: pageOrParams, limit: 20 }
        : { page: 1, limit: 20, ...pageOrParams };
    return apiClient.get<{
      success: boolean;
      data: AuditLog[];
      pagination?: AdminPagination;
    }>('/admin/local/audit-logs', {
      params: {
        page: opts.page,
        limit: opts.limit,
        ...(opts.action && opts.action !== 'ALL' ? { action: opts.action } : {}),
        ...(opts.search ? { search: opts.search } : {}),
      },
      ...(opts.signal ? { signal: opts.signal } : {}),
    });
  },

  getDemandInsights: (city?: string) =>
    apiClient.get<{ success: boolean; data: DemandInsight[] }>(
      '/admin/demand-insights',
      { params: city ? { city } : undefined },
    ),

  getStats: () =>
    apiClient.get<{ success: boolean; data: Record<string, unknown> }>(
      '/admin/stats',
    ),

  getPayoutAccounts: (params?: { kycStatus?: string; search?: string; page?: number; limit?: number; signal?: AbortSignal;regionCode?:RegionCode }) =>
    apiClient.get<{
      success: boolean;
      data: AdminPayoutAccountRecord[];
      pagination?: AdminPagination;
    }>('/admin/payouts/accounts', {
      params: {
        page: params?.page ?? 1,
        limit: params?.limit ?? 20,
        ...(params?.kycStatus && params.kycStatus !== 'ALL' ? { kycStatus: params.kycStatus } : {}),
        ...(params?.search ? { search: params.search } : {}),
      },
      ...(params?.signal ? { signal: params.signal } : {}),
      regionCode:params?.regionCode,
    }),

  reviewPayoutAccountKyc: (
    accountId: string,
    data: { status: 'VERIFIED' | 'REJECTED'; payoutsEnabled?: boolean; reason?: string },
    regionCode?:RegionCode,
  ) =>
    apiClient.patch<{ success: boolean; data: AdminPayoutAccountRecord }>(
      `/admin/payouts/accounts/${accountId}/kyc`,
      data,{regionCode,skipRetry:true},
    ),

  getPayoutBatches: (params?: { status?: string; vendorAccountId?: string; page?: number; limit?: number; signal?: AbortSignal;regionCode?:RegionCode }) =>
    apiClient.get<{
      success: boolean;
      data: AdminPayoutBatchRecord[];
      pagination?: AdminPagination;
    }>('/admin/payouts/batches', {
      params: {
        page: params?.page ?? 1,
        limit: params?.limit ?? 20,
        ...(params?.status && params.status !== 'ALL' ? { status: params.status } : {}),
        ...(params?.vendorAccountId ? { vendorAccountId: params.vendorAccountId } : {}),
      },
      ...(params?.signal ? { signal: params.signal } : {}),
      regionCode:params?.regionCode,
    }),

  updatePayoutBatchStatus: (
    batchId: string,
    data: { status: 'PROCESSING' | 'PAID_OUT' | 'FAILED'; providerPayoutId?: string },
  ) =>
    apiClient.patch<{ success: boolean; data: AdminPayoutBatchRecord }>(
      `/admin/payouts/batches/${batchId}/status`,
      data,
    ),

  generatePayoutBatchInvoice: (batchId: string,regionCode?:RegionCode) =>
    apiClient.post<{ success: boolean; data: VendorInvoice }>(
      `/admin/payouts/batches/${batchId}/invoice`,
      {},{regionCode,skipRetry:true},
    ),

  listSupportTickets: (params?: { status?: string; priority?: string; category?: string; search?: string; page?: number; limit?: number; signal?: AbortSignal }) =>
    apiClient.get<{
      success: boolean;
      data: SupportTicket[];
      pagination?: AdminPagination;
    }>('/admin/support/tickets', {
      params: {
        page: params?.page ?? 1,
        limit: params?.limit ?? 20,
        ...(params?.status && params.status !== 'ALL' ? { status: params.status } : {}),
        ...(params?.priority && params.priority !== 'ALL' ? { priority: params.priority } : {}),
        ...(params?.category && params.category !== 'ALL' ? { category: params.category } : {}),
        ...(params?.search ? { search: params.search } : {}),
      },
      ...(params?.signal ? { signal: params.signal } : {}),
    }),

  getSupportTicketDetail: (ticketId: string) =>
    apiClient.get<{ success: boolean; data: SupportTicket }>(
      `/admin/support/tickets/${ticketId}`,
    ),

  replySupportTicket: (ticketId: string, body: string, isInternal = false) =>
    apiClient.post<{ success: boolean; data: SupportTicketMessage }>(
      `/admin/support/tickets/${ticketId}/messages`,
      { body, isInternal },
    ),

  updateSupportTicketStatus: (
    ticketId: string,
    data: { status: string; resolutionNote?: string },
  ) =>
    apiClient.patch<{ success: boolean; data: SupportTicket }>(
      `/admin/support/tickets/${ticketId}/status`,
      data,
    ),

  getFlags: async (): Promise<PlatformFlags> => {
    const res = await fetchClient<{ data: PlatformFlags }>('/admin/flags');
    return validateContract(
      PlatformFlagsSchema,
      unwrap(res),
      'GET /admin/flags',
    ) as unknown as PlatformFlags;
  },

  updateFlags: async (
    payload: Partial<PlatformFlags>,
  ): Promise<PlatformFlags> => {
    const res = await fetchClient<{ data: PlatformFlags }>('/admin/flags', {
      method: 'PATCH',
      body: payload,
    });
    return validateContract(
      PlatformFlagsSchema,
      unwrap(res),
      'PATCH /admin/flags',
    ) as unknown as PlatformFlags;
  },

  getRegions: async (): Promise<RegionLaunchConfig[]> => {
    const res = await fetchClient<{ data: RegionLaunchConfig[] }>(
      '/admin/regions',
    );
    const items = unwrap(res);
    return (Array.isArray(items) ? items : []).map((region) =>
      validateContract(RegionLaunchConfigSchema, region, 'GET /admin/regions'),
    ) as unknown as RegionLaunchConfig[];
  },

  updateRegionFlags: async (
    regionCode: string,
    payload: Partial<
      Pick<
        RegionLaunchConfig,
        'marketplaceEnabled' | 'checkoutEnabled' | 'isActive' | 'readOnlyMode'
      >
    >,
  ): Promise<RegionLaunchConfig> => {
    const res = await fetchClient<{ data: RegionLaunchConfig }>(
      `/admin/regions/${encodeURIComponent(regionCode)}`,
      {
        method: 'PATCH',
        body: payload,
      },
    );
    return unwrap(res);
  },
};

export const adminApi = {
  ...localAdminApi,
  getBusinessById: async (id: string): Promise<Business> => {
    const res = await localAdminApi.getBusinessById(id);
    return unwrap(res);
  },
};
