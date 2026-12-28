import {verifiesLocalReservationFilter,type VendorReservationFilter} from '@/lib/vendorReservationProof';
import { verifiedListingPage } from '@/lib/vendorDraftFlow';
import { verifiedLeadPage, type NormalizedLeadStatus } from '@/lib/verifiedVendorLeads';
import apiClient, { APIError, fetchClient, type RequestOptions } from './client';
import {
  buildVendorStatusUpdatePayload,
  VendorStatusActionInput,
} from '@/lib/bookingHelpers';
import {
  BusinessSummarySchema,
  VendorDashboardSummarySchema,
  VendorLedgerEnvelopeSchema,
  VendorReservationsEnvelopeSchema,
  normalizePaginationMeta,
  type NormalizedPagination,
  validateContract,
} from './schemas';
import type {
  BookingRequest,
  Business,
  BusinessConversation,
  BusinessMedia,
  BusinessMessage,
  BusinessOffer,
  BusinessReview,
  BusinessService,
  Campaign,
  Reservation,
  ServiceAvailabilityOverride,
  ServiceTimeSlot,
  VendorDashboardData,
  VendorGstStatement,
  VendorOrganizationPortfolio,
  VendorPayoutsResponse,
  VendorProfile,
  VendorWalletLedgerEntry,
  VendorWalletSummary,
  VerificationDocumentInput,
  VendorSetupChecklistSummary,
  PhoneOtpSendResponse,
  PhoneOtpVerifyResponse,
  BusinessTeamRoster,
  BusinessMemberRecord,
  SupportTicket,
  SupportTicketMessage,
  VendorInvoice,
} from '@/types/local.types';

function unwrap<T>(res: { data?: T } | T): T {
  if (res && typeof res === 'object' && 'data' in res && res.data !== undefined) {
    return res.data;
  }
  return res as T;
}

/** Ensures minor-unit BigInt strings convert safely to major currency units without 32-bit overflow. */
export function formatMinorBigIntToMajor(
  val?: string | number | bigint | null,
): number {
  if (val === undefined || val === null || val === '') return 0;
  try {
    if (typeof val === 'bigint') return Number(val) / 100;
    const clean = String(val).trim().split('.')[0] || '0';
    return Number(BigInt(clean)) / 100;
  } catch {
    const n = Number(val);
    return Number.isFinite(n) ? n / 100 : 0;
  }
}

export const localVendorApi = {
  getDashboard: () =>
    apiClient.get<{ success: boolean; data: VendorDashboardData }>(
      '/vendor/dashboard',
    ),

  getDashboardSummary: async (options?:Pick<RequestOptions,'signal'|'regionCode'>) => {
    const res = await apiClient.get<{ success: boolean; data: Record<string, unknown> }>(
      '/vendor/dashboard/summary',
      options,
    );
    if(res.success!==true)throw new APIError(502,'VENDOR_DASHBOARD_UNAVAILABLE','Current vendor dashboard is unavailable.');
    return validateContract(VendorDashboardSummarySchema,res.data,'GET /vendor/dashboard/summary',{strict:true});
  },

  getSession: (options?:Pick<RequestOptions,'signal'|'regionCode'>) =>
    apiClient.get<{
      success: boolean;
      data: {
        hasVendorAccount: boolean;
        vendor: VendorProfile | null;
        token?: string | null;
        vendorRegistrationEnabled?: boolean;
        draftReceiptsVersion?: number;
      };
    }>('/vendor/session',options),

  register: (data: { email: string; password: string; phone?: string }) =>
    apiClient.post<{
      success: boolean;
      data: { vendor: VendorProfile; token?: string; refreshToken?: string };
    }>('/vendor/register', data),

  activateBusinessMode: (phone?: string) =>
    apiClient.post<{
      success: boolean;
      data: { vendor: VendorProfile; isNew?: boolean };
    }>('/vendor/session', phone ? { phone } : {}),

  getProfile: () =>
    apiClient.get<{ success: boolean; data: VendorProfile }>('/vendor/me'),

  updateProfile: (data: Partial<VendorProfile>) =>
    apiClient.patch<{ success: boolean; data: VendorProfile }>(
      '/vendor/me',
      data,
    ),

  getBusinesses: (options?:Pick<RequestOptions,'signal'|'regionCode'>) =>
    apiClient.get<{ success: boolean; data: Business[] }>('/vendor/businesses',options),

  getBusinessesSummary: async (params?: {
    page?: number;
    limit?: number;
    search?: string;
    status?: string;
    verified?: boolean;
    sort?: 'recent' | 'name' | 'location';
    signal?: AbortSignal;
    regionCode?: RequestOptions['regionCode'];
  }) => {
    const res = await apiClient.get<{
      success: boolean;
      data: Business[];
      pagination?: NormalizedPagination;
    }>('/vendor/businesses', {
      params: {
        view: 'summary',
        page: params?.page ?? 1,
        limit: params?.limit ?? 20,
        ...(params?.search ? { search: params.search } : {}),
        ...(params?.status && params.status !== 'ALL' ? { status: params.status } : {}),
        ...(params?.verified !== undefined ? { verified: String(params.verified) } : {}),
        ...(params?.sort ? { sort: params.sort } : {}),
      },
      ...(params?.signal ? { signal: params.signal } : {}),
      regionCode: params?.regionCode,
    });
    if (!verifiedListingPage(res, params?.page ?? 1, params?.limit ?? 20, params?.regionCode ?? '')) {
      throw new APIError(0, 'VENDOR_LIST_UNCONFIRMED', 'The listing directory could not be verified. Please retry.');
    }
    const list = res.data;
    return {
      items: list.map((b) =>
        validateContract(BusinessSummarySchema, b, 'GET /vendor/businesses?view=summary'),
      ) as unknown as Business[],
      pagination: normalizePaginationMeta(res.pagination, list.length),
    };
  },

  createBusiness: (
    data: Partial<Business> & Record<string, unknown>,
    options?: Pick<RequestOptions, 'regionCode' | 'skipRetry' | 'skipAuthRefresh' | 'idempotencyKey'>,
  ) =>
    apiClient.post<{ success: boolean; data: Business; draftRequestKey?: string; replayed?: boolean }>(
      '/vendor/businesses',
      data,
      options,
    ),

  getBusinessById: (id: string, options?: { view?: 'summary' | 'full'; signal?: AbortSignal;regionCode?:RequestOptions['regionCode'] }) =>
    apiClient.get<{ success: boolean; data: Business }>(
      `/vendor/businesses/${id}`,
      {
        ...(options?.view ? { params: { view: options.view } } : {}),
        ...(options?.signal ? { signal: options.signal } : {}),
        regionCode:options?.regionCode,
      },
    ),

  updateBusiness: (id: string, data: Partial<Business> & Record<string, unknown>, options?: Pick<RequestOptions,'regionCode'|'signal'|'skipRetry'|'skipAuthRefresh'>) =>
    apiClient.patch<{ success: boolean; data: Business }>(
      `/vendor/businesses/${id}`,
      data,
      options,
    ),

  setListingTimeZone: (id: string, data: { timeZone: string; expectedTimeZone: string | null }, options?: Pick<RequestOptions,'regionCode'|'skipRetry'|'skipAuthRefresh'>) =>
    apiClient.patch<{ success: boolean; data: { id: string; vendorId: string; regionCode: string; timeZone: string } }>(
      `/vendor/businesses/${id}/time-zone`, data, options,
    ),

  getOverview: (id: string) =>
    apiClient.get<{ success: boolean; data: Record<string, unknown> }>(
      `/vendor/businesses/${id}/overview`,
    ),

  getFreshness: (id: string) =>
    apiClient.get<{
      success: boolean;
      data: {
        priceFresh: boolean;
        availabilityFresh: boolean;
        verificationFresh: boolean;
        needsUpdate: boolean;
        warnings?: string[];
      };
    }>(`/vendor/businesses/${id}/freshness`),

  getCompleteness: (id: string) =>
    apiClient.get<{
      success: boolean;
      data: { score: number; missingFields: string[] };
    }>(`/vendor/businesses/${id}/completeness`),

  getSetupChecklist: (businessId: string) =>
    apiClient.get<{ success: boolean; data: VendorSetupChecklistSummary }>(
      `/vendor/businesses/${businessId}/setup-checklist`,
    ),

  sendPhoneOtp: (phone: string) =>
    apiClient.post<{ success: boolean; data: PhoneOtpSendResponse }>(
      '/vendor/phone/otp/send',
      { phone },
    ),

  verifyPhoneOtp: (code: string, phone?: string) =>
    apiClient.post<{ success: boolean; data: PhoneOtpVerifyResponse }>(
      '/vendor/phone/otp/verify',
      { code, ...(phone ? { phone } : {}) },
    ),

  requestVerification: (
    businessId: string,
    documents: Array<{
      documentType: string;
      documentUrl: string;
      issuedAt?: string;
      expiresAt?: string;
      metadataJson?: Record<string, unknown>;
    }> = [],
    enforceRequiredDocs = true,
    options?: Pick<RequestOptions,'regionCode'|'signal'>,
  ) =>
    apiClient.post<{ success: boolean; data: Record<string, unknown> }>(
      `/vendor/businesses/${businessId}/verification`,
      { documents, enforceRequiredDocs },
      { ...options, skipRetry: true, skipAuthRefresh: true },
    ),

  getVerification: (businessId: string, options?: Pick<RequestOptions,'regionCode'|'signal'>) =>
    apiClient.get<{
      success: boolean;
      data: {
        businessId: string;
        status: string;
        kycState?: string | null;
        rejectionReason?: string | null;
        lastVerifiedAt?: string | null;
        requiredKycDocs?: string[];
        requiredDocuments?: Array<{
          key: string;
          label: string;
          hint: string;
          isRequired: boolean;
        }>;
        verificationRecord?: {
          id: string;
          status: string;
          rejectionReason?: string | null;
          verifiedAt?: string | null;
          reviewedBy?: string | null;
          documents?: Array<{
            id: string;
            documentType: string;
            documentUrl: string;
            status: string;
            rejectionNote?: string | null;
            issuedAt?: string | null;
            expiresAt?: string | null;
            metadataJson?: Record<string, unknown>;
            createdAt?: string;
          }>;
          history?: Array<{
            id: string;
            fromStatus: string;
            toStatus: string;
            changedBy: string;
            reason?: string | null;
            createdAt: string;
          }>;
        } | null;
        signals?: Record<string, unknown>;
      };
    }>(`/vendor/businesses/${businessId}/verification`, options),

  uploadKycDocumentFile: (
    businessId: string,
    file: File,
    opts: { documentType: string; issuedAt?: string; expiresAt?: string },
    options?: Pick<RequestOptions,'regionCode'|'signal'>,
  ) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('documentType', opts.documentType);
    if (opts.issuedAt) formData.append('issuedAt', opts.issuedAt);
    if (opts.expiresAt) formData.append('expiresAt', opts.expiresAt);
    return apiClient.post<{
      success: boolean;
      data: {
        documentType: string;
        documentUrl: string;
        issuedAt?: string;
        expiresAt?: string;
        metadataJson?: Record<string, unknown>;
        signedPreviewUrl?: string;
        signedExpiresAt?: string;
        uploadReceipt?: string;
      };
    }>(`/vendor/businesses/${businessId}/verification/documents/upload`, formData, { ...options, skipRetry: true, skipAuthRefresh: true });
  },

  getKycDocumentSignedUrl: (businessId: string, documentId: string, options?: Pick<RequestOptions,'regionCode'|'signal'>) =>
    apiClient.get<{
      success: boolean;
      data: { signedUrl: string; expiresAt: string; isPrivate: boolean };
    }>(`/vendor/businesses/${businessId}/verification/documents/${documentId}/signed-url`, { ...options, skipRetry: true, skipAuthRefresh: true }),

  getMedia: (businessId: string) =>
    apiClient.get<{ success: boolean; data: BusinessMedia[] }>(
      `/vendor/businesses/${businessId}/media`,
    ),

  uploadMedia: (businessId: string, data: Partial<BusinessMedia>) =>
    apiClient.post<{ success: boolean; data: BusinessMedia }>(
      `/vendor/businesses/${businessId}/media`,
      data,
    ),

  uploadMediaFile: (
    businessId: string,
    file: File,
    opts?: { mediaType?: string; isCover?: boolean; altText?: string },
  ) => {
    const formData = new FormData();
    formData.append('file', file);
    if (opts?.mediaType) formData.append('mediaType', opts.mediaType);
    if (opts?.isCover !== undefined) formData.append('isCover', String(opts.isCover));
    if (opts?.altText?.trim()) formData.append('altText', opts.altText.trim());
    return apiClient.post<{ success: boolean; data: BusinessMedia }>(
      `/vendor/businesses/${businessId}/media/upload`,
      formData,
    );
  },

  deleteMedia: (mediaId: string) =>
    apiClient.delete<{ success: boolean }>(`/vendor/media/${mediaId}`),

  reorderMedia: (
    businessId: string,
    updates: { id: string; sortOrder: number }[],
  ) =>
    apiClient.patch<{ success: boolean }>(
      `/vendor/businesses/${businessId}/media/reorder`,
      { updates },
    ),

  setCoverMedia: (businessId: string, mediaId: string) =>
    apiClient.patch<{ success: boolean }>(
      `/vendor/businesses/${businessId}/media/cover`,
      { mediaId },
    ),

  updateMediaOrder: (mediaId: string, order: number) =>
    apiClient.patch<{ success: boolean; data: BusinessMedia }>(
      `/vendor/media/${mediaId}/order`,
      { order },
    ),

  setMediaCover: (mediaId: string) =>
    apiClient.patch<{ success: boolean; data: BusinessMedia }>(
      `/vendor/media/${mediaId}/cover`,
    ),

  getOffers: (businessId: string) =>
    apiClient.get<{ success: boolean; data: BusinessOffer[] }>(
      `/vendor/businesses/${businessId}/offers`,
    ),

  getOfferDetail: (offerId: string) =>
    apiClient.get<{ success: boolean; data: BusinessOffer }>(
      `/vendor/offers/${offerId}`,
    ),

  createOffer: (businessId: string, data: Partial<BusinessOffer> & {expectedListingTimeZone?:string}) =>
    apiClient.post<{ success: boolean; data: BusinessOffer }>(
      `/vendor/businesses/${businessId}/offers`,
      data,
    ),

  updateOffer: (offerId: string, data: Partial<BusinessOffer> & {expectedListingTimeZone?:string}) =>
    apiClient.put<{ success: boolean; data: BusinessOffer }>(
      `/vendor/offers/${offerId}`,
      data,
    ),

  updateOfferStatus: (
    offerId: string,
    status: 'active' | 'inactive' | 'expired' | string,
  ) =>
    apiClient.patch<{ success: boolean; data: BusinessOffer }>(
      `/vendor/offers/${offerId}/status`,
      { status },
    ),

  deleteOffer: (offerId: string) =>
    apiClient.delete<{ success: boolean }>(`/vendor/offers/${offerId}`),

  getServices: (businessId: string) =>
    apiClient.get<{ success: boolean; data: BusinessService[] }>(
      `/vendor/businesses/${businessId}/services`,
    ),

  createService: (businessId: string, data: Partial<BusinessService>) =>
    apiClient.post<{ success: boolean; data: BusinessService }>(
      `/vendor/businesses/${businessId}/services`,
      data,
    ),

  updateService: (serviceId: string, data: Partial<BusinessService>) =>
    apiClient.patch<{ success: boolean; data: BusinessService }>(
      `/vendor/services/${serviceId}`,
      data,
    ),

  deleteService: (serviceId: string) =>
    apiClient.delete<{ success: boolean }>(`/vendor/services/${serviceId}`),

  duplicateService: (serviceId: string) =>
    apiClient.post<{ success: boolean; data: BusinessService }>(
      `/vendor/services/${serviceId}/duplicate`,
    ),

  submitServiceForReview: (serviceId: string) =>
    apiClient.post<{ success: boolean; data: BusinessService }>(
      `/vendor/services/${serviceId}/submit`,
    ),

  getLeads: async (
    businessId: string,
    params: { status?: string; page?: number; limit?: number } = {},
    options?: Pick<RequestOptions, 'signal' | 'regionCode'>,
  ) => {
    const page = params.page ?? 1;
    const limit = params.limit ?? 20;
    const res = await apiClient.get<unknown>(
      `/vendor/businesses/${businessId}/leads`,
      { ...options, params: { ...params, page, limit } },
    );
    return verifiedLeadPage(res, businessId, page, limit, options?.regionCode);
  },

  updateLeadStatus: (
    leadId: string,
    status: NormalizedLeadStatus,
    vendorNotes?: string,
    options?: Pick<RequestOptions, 'signal' | 'regionCode'>,
  ) =>
    apiClient.patch<unknown>(`/vendor/leads/${leadId}/status`, {
      status,
      ...(vendorNotes !== undefined ? { vendorNotes } : {}),
    }, { ...options, skipRetry: true, skipAuthRefresh: true }),

  updateLeadFollowUpDate: (
    businessId: string,
    leadId: string,
    followUpDate: string | null,
    expectedFollowUpDate: string | null,
    options?: Pick<RequestOptions, 'signal' | 'regionCode'>,
    expectedListingTimeZone?:string,
  ) => apiClient.patch<unknown>(
    `/vendor/businesses/${encodeURIComponent(businessId)}/leads/${encodeURIComponent(leadId)}/follow-up`,
    {followUpDate, expectedFollowUpDate,...(expectedListingTimeZone?{expectedListingTimeZone}:{})}, { ...options, skipRetry: true, skipAuthRefresh: true },
  ),

  getAllBookingRequests: (params?: {
    statusGroup?: 'new' | 'accepted' | 'upcoming' | 'past' | 'all';
    status?: string;
    search?: string;
    page?: number;
    limit?: number;
  },options?:Pick<RequestOptions,'signal'|'regionCode'>) =>
    apiClient.get<{
      success: boolean;
      data: BookingRequest[];
      requests?: BookingRequest[];
      pagination?: {
        page: number;
        limit: number;
        total: number;
        totalPages: number;
      };
      counts?: {
        new: number;
        upcoming: number;
        past: number;
      };
    }>('/vendor/booking-requests', { params,...options }),

  getBookingRequests: (
    businessId: string,
    params?: { status?: string; page?: number; limit?: number },
  ) =>
    apiClient.get<{
      success: boolean;
      data: BookingRequest[];
      pagination?: { page: number; limit: number; total: number; totalPages: number };
    }>(
      `/vendor/businesses/${businessId}/booking-requests`,
      params ? { params } : undefined,
    ),

  getBookingRequestDetail: (requestId: string,options?:Pick<RequestOptions,'signal'|'regionCode'>) =>
    apiClient.get<{ success: boolean; data: BookingRequest }>(
      `/vendor/booking-requests/${requestId}`,options,
    ),

  updateBookingRequestStatus: (
    requestId: string,
    status: VendorStatusActionInput,
    reason?: string,
    options?:Pick<RequestOptions,'regionCode'|'skipRetry'|'skipAuthRefresh'|'idempotencyKey'>,
    expected?:{expectedStatus?:string;expectedVersion?:number},
  ) => {
    const payload = buildVendorStatusUpdatePayload(status, reason);
    if (payload.action === 'complete') {
      // A booking request ID is not a reservation ID. Never guess, and never
      // fall back to a second mutation when a completion outcome is unknown.
      return Promise.reject(new APIError(409,'RESERVATION_COMPLETION_REQUIRES_RESERVATION',
        'Review the exact current reservation before completing it.'));
    }

    return apiClient.patch<{ success: boolean; data: BookingRequest }>(
      `/vendor/booking-requests/${requestId}`,
      {action:payload.action,...(payload.reason?{reason:payload.reason}:{}),...expected},options,
    );
  },

  getReservations: async (
    businessId: string,
    params?: VendorReservationFilter & { page?: number; limit?: number },
    options?:Pick<RequestOptions,'signal'|'regionCode'>,
  ) => {
    const res = await apiClient.get<{
      success: boolean;
      data:
        | Reservation[]
        | { reservations: Reservation[]; pagination?: Record<string, unknown>; arrivalFilter?: {fromUtc?:unknown;throughUtc?:unknown;timezone?:unknown;fromLocal?:unknown;throughLocal?:unknown;startAt?:unknown;endBefore?:unknown} };
      pagination?: Record<string, unknown>;
    }>(
      `/vendor/businesses/${businessId}/reservations`,
      {...options,params},
    );
    if(options){
      const data=res.data,items=Array.isArray(data)?data:data?.reservations,meta=Array.isArray(data)?res.pagination:data?.pagination??res.pagination;
      if(params?.arrivalFromUtc||params?.arrivalThroughUtc){
        const proof=Array.isArray(data)?undefined:data?.arrivalFilter;
        if(!params.arrivalFromUtc||!params.arrivalThroughUtc||proof?.fromUtc!==params.arrivalFromUtc||proof?.throughUtc!==params.arrivalThroughUtc||proof?.timezone!=='UTC')throw Error('Current server cannot verify the UTC arrival filter.');
      }
      if(params&&(params.arrivalFromLocal||params.arrivalThroughLocal||params.arrivalTimeZone)&&!verifiesLocalReservationFilter(Array.isArray(data)?undefined:data?.arrivalFilter,params))throw Error('Current server cannot verify the listing-local arrival filter.');
      const requestedPage=params?.page??1,requestedLimit=params?.limit??20;
      if(res.success!==true||!Array.isArray(items)||!meta||!Number.isSafeInteger(meta.total)||!Number.isSafeInteger(meta.page)||!Number.isSafeInteger(meta.limit)||meta.page!==requestedPage||meta.limit!==requestedLimit||Number(meta.total)<0||items.length!==Math.min(requestedLimit,Math.max(0,Number(meta.total)-(requestedPage-1)*requestedLimit))||!Number.isSafeInteger(meta.totalPages)||(Number(meta.total)===0?!(meta.totalPages===0||meta.totalPages===1):meta.totalPages!==Math.ceil(Number(meta.total)/requestedLimit)))throw Error('Current reservation page unavailable');
    }
    const validated = validateContract(
      VendorReservationsEnvelopeSchema,
      res.data ?? [],
      `GET /vendor/businesses/${businessId}/reservations`,
    );
    const items = Array.isArray(validated)
      ? (validated as unknown as Reservation[])
      : ((validated.reservations ?? validated.items ?? []) as unknown as Reservation[]);
    return {
      ...res,
      data: items,
      pagination: Array.isArray(validated)
        ? normalizePaginationMeta(res.pagination, items.length)
        : normalizePaginationMeta(validated.pagination ?? res.pagination, items.length),
    };
  },

  completeReservation: (reservationId: string,options?:Pick<RequestOptions,'regionCode'>) =>
    apiClient.patch<{ success: boolean; data: Reservation }>(
      `/vendor/reservations/${reservationId}/complete`,undefined,{...options,skipRetry:true},
    ),

  getReservationDetail: (reservationId: string,options?:Pick<RequestOptions,'signal'|'regionCode'>) =>
    apiClient.get<{ success: boolean; data: Reservation }>(
      `/vendor/reservations/${reservationId}`,options,
    ),

  getReviews: async (
    businessId: string,
    params?: { page?: number; limit?: number; provenance?: string },
  ) => {
    const res = await apiClient.get<{
      success: boolean;
      data:
        | BusinessReview[]
        | { reviews?: BusinessReview[]; items?: BusinessReview[]; pagination?: Record<string, unknown> };
      reviews?: BusinessReview[];
      pagination?: Record<string, unknown>;
    }>(
      `/vendor/businesses/${businessId}/reviews`,
      params ? { params } : undefined,
    );
    const items = Array.isArray(res.data)
      ? res.data
      : Array.isArray(res.reviews)
        ? res.reviews
        : (res.data?.reviews ?? res.data?.items ?? []);
    const rawPagination =
      res.pagination ??
      (!Array.isArray(res.data) ? res.data?.pagination : undefined);
    return {
      ...res,
      data: items,
      pagination: normalizePaginationMeta(rawPagination, items.length),
    };
  },

  replyToReview: (reviewId: string, reply: string) =>
    apiClient.post<{ success: boolean; data: BusinessReview }>(
      `/vendor/reviews/${reviewId}/reply`,
      { reply, replyText: reply },
    ),

  getCampaigns: (businessId: string) =>
    apiClient.get<{ success: boolean; data: Campaign[] }>(
      `/vendor/businesses/${businessId}/campaigns`,
    ),

  createCampaign: (
    businessId: string,
    data: {
      name: string;
      startAt: string;
      endAt: string;
      dailyBudgetMinor: number;
      totalBudgetMinor: number;
      campaignType?: string;
      billingModel?: 'CPC' | 'CPM' | 'FIXED_PLACEMENT';
      unitBidMinor?: number;
      placements?: string[];
      targetCities?: Array<{
        city: string;
        country?: string;
        latitude?: number;
        longitude?: number;
        radiusKm?: number;
      }>;
      targetCategoryIds?: string[];
      targetMasterItemIds?: string[];
      targetingConfig?: Record<string, unknown>;
    },
  ) =>
    apiClient.post<{ success: boolean; data: Campaign }>(
      `/vendor/businesses/${businessId}/campaigns`,
      data,
    ),

  updateCampaignStatus: (
    campaignId: string,
    status: 'draft' | 'pending_review' | 'active' | 'paused' | 'completed' | 'rejected',
  ) =>
    apiClient.patch<{ success: boolean; data: Campaign }>(
      `/vendor/campaigns/${campaignId}/status`,
      { status },
    ),

  getAnalytics: (businessId: string, timeframe?: string,options?:Pick<RequestOptions,'signal'|'regionCode'>) =>
    apiClient.get<{ success: boolean; data: Record<string, unknown> }>(
      `/vendor/businesses/${businessId}/analytics`,
      {...options,params:{timeframe}},
    ),

  getInboxConversations: (businessId?: string, options?: Pick<RequestOptions,'signal'|'regionCode'>) =>
    apiClient.get<{ success: boolean; data: BusinessConversation[] }>(
      '/vendor/inbox/conversations',
      { ...options, ...(businessId ? { params: { businessId } } : {}) },
    ),

  getConversationMessages: (conversationId: string) =>
    apiClient.get<{
      success: boolean;
      data: { conversation: BusinessConversation; messages: BusinessMessage[] };
    }>(`/vendor/inbox/conversations/${conversationId}/messages`),

  sendConversationMessage: (
    conversationId: string,
    body: string,
    bookingRequestId?: string,
  ) =>
    apiClient.post<{
      success: boolean;
      data: { conversation: BusinessConversation; message: BusinessMessage };
    }>(`/vendor/inbox/conversations/${conversationId}/messages`, {
      body,
      ...(bookingRequestId ? { bookingRequestId } : {}),
    }),

  markConversationRead: (conversationId: string) =>
    apiClient.patch<{ success: boolean }>(
      `/vendor/inbox/conversations/${conversationId}/read`,
    ),

  getPayoutSettings: (options?:Pick<RequestOptions,'signal'|'regionCode'>) =>
    apiClient.get<{ success: boolean; data: VendorPayoutsResponse }>(
      '/vendor/payouts',options,
    ),

  verifyPayoutStepUp: (payload: {
    password?: string;
    idToken?: string;
    confirmEmail?: string;
    confirmPhrase?: string;
  }) =>
    fetchClient<{
      success: boolean;
      data: { verified: boolean; expiresInSeconds: number };
    }>('/vendor/payouts/step-up', {
      method: 'POST',
      body: payload,
    }),

  updatePayoutSettings: (data: {
    accountHolderName: string;
    upiId?: string;
    bankName?: string;
    accountNumber?: string;
    ifscCode?: string;
    payoutSchedule?: 'daily' | 'weekly' | 'monthly';
    razorpayLinkedAccountId?: string;
    stripeConnectedAccountId?: string;
    iban?: string;
    swiftCode?: string;
    bankCountry?: string;
    payoutCurrency?: string;
  }) =>
    apiClient.put<{ success: boolean; data: VendorPayoutsResponse }>(
      '/vendor/payouts',
      data,
    ),

  getOrganization: () =>
    apiClient.get<{ success: boolean; data: VendorOrganizationPortfolio }>(
      '/vendor/organization',
    ),

  uploadOrganizationLogo: (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return apiClient.post<{
      success: boolean;
      data: { logoUrl: string; provider?: string; publicId?: string };
    }>('/vendor/organization/logo/upload', formData);
  },

  updateOrganization: (data: Partial<VendorOrganizationPortfolio>) =>
    apiClient.patch<{ success: boolean; data: VendorOrganizationPortfolio }>(
      '/vendor/organization',
      data,
    ),

  getTimeSlots: (serviceId: string, params?: { from?: string; to?: string }) =>
    apiClient.get<{ success: boolean; data: ServiceTimeSlot[] }>(
      `/vendor/services/${serviceId}/time-slots`,
      params ? { params } : undefined,
    ),

  upsertTimeSlots: (
    serviceId: string,
    slots: Array<{
      slotDate: string;
      startTime: string;
      endTime?: string;
      totalSeats: number;
      isBlocked?: boolean;
    }>,
  ) =>
    apiClient.post<{ success: boolean; data: ServiceTimeSlot[] }>(
      `/vendor/services/${serviceId}/time-slots`,
      { slots },
    ),

  getWallet: (options?:Pick<RequestOptions,'signal'|'regionCode'>) =>
    apiClient.get<{ success: boolean; data: VendorWalletSummary }>(
      '/vendor/wallet',options,
    ),

  getLedger: async (page = 1, limit = 25,options?:Pick<RequestOptions,'signal'|'regionCode'>) => {
    const res = await apiClient.get<{
      success: boolean;
      data: {
        items: VendorWalletLedgerEntry[];
        total?: number;
        page?: number;
        limit?: number;
        pagination?: {
          page: number;
          limit: number;
          total: number;
          totalPages: number;
        };
      };
    }>('/vendor/ledger', { ...options,params: { page, limit } });
    if(res.success!==true||!res.data||!Array.isArray(res.data.items))throw Error('Wallet ledger unavailable');
    const proof=res.data.pagination??res.data;
    if(!Number.isSafeInteger(proof.total)||!Number.isSafeInteger(proof.page)||!Number.isSafeInteger(proof.limit)||Number(proof.total)<res.data.items.length||Number(proof.page)!==page||Number(proof.limit)!==limit||res.data.items.length>limit)throw Error('Wallet ledger pagination unavailable');
    const validated = validateContract(
      VendorLedgerEnvelopeSchema,
      res.data,
      'GET /vendor/ledger',
    );
    const items = (validated.items ?? []) as unknown as VendorWalletLedgerEntry[];
    const pagination = normalizePaginationMeta(
      validated.pagination ?? {
        page: validated.page ?? page,
        limit: validated.limit ?? limit,
        total: validated.total ?? items.length,
      },
      items.length,
    );
    return {
      ...res,
      data: {
        items,
        pagination,
      },
    };
  },

  createPayoutBatch: (amountMinor?: string | number) =>
    apiClient.post<{ success: boolean; data: Record<string, unknown> }>(
      '/vendor/payouts/batch',
      amountMinor !== undefined ? { amountMinor: String(amountMinor) } : {},
    ),

  getGstStatements: (params?: { from?: string; to?: string },options?:Pick<RequestOptions,'signal'|'regionCode'>) =>
    apiClient.get<{ success: boolean; data: VendorGstStatement }>(
      '/vendor/gst-statements',
      {...options,params},
    ),

  getInvoices: (options?:Pick<RequestOptions,'signal'|'regionCode'>) =>
    apiClient.get<{ success: boolean; data: VendorInvoice[] }>('/vendor/invoices',options),

  getInvoiceDetail: (invoiceId: string) =>
    apiClient.get<{ success: boolean; data: VendorInvoice }>(
      `/vendor/invoices/${invoiceId}`,
    ),

  getBusinessMembers: (businessId: string) =>
    apiClient.get<{ success: boolean; data: BusinessTeamRoster }>(
      `/vendor/businesses/${businessId}/members`,
    ),

  inviteBusinessMember: (
    businessId: string,
    data: { email: string; role: 'manager' | 'staff' },
  ) =>
    apiClient.post<{ success: boolean; data: BusinessMemberRecord }>(
      `/vendor/businesses/${businessId}/members`,
      data,
    ),

  updateBusinessMember: (
    businessId: string,
    memberId: string,
    data: { role?: 'manager' | 'staff'; status?: 'active' | 'suspended' },
  ) =>
    apiClient.patch<{ success: boolean; data: BusinessMemberRecord }>(
      `/vendor/businesses/${businessId}/members/${memberId}`,
      data,
    ),

  removeBusinessMember: (businessId: string, memberId: string) =>
    apiClient.delete<{ success: boolean; data: BusinessMemberRecord }>(
      `/vendor/businesses/${businessId}/members/${memberId}`,
    ),

  listSupportTickets: (params?: { status?: string; page?: number; limit?: number }) =>
    apiClient.get<{
      success: boolean;
      data: SupportTicket[];
      pagination?: NormalizedPagination;
    }>('/vendor/support/tickets', params ? { params } : undefined),

  createSupportTicket: (data: {
    businessId?: string;
    bookingRequestId?: string;
    category?: string;
    priority?: string;
    subject: string;
    description: string;
  }) =>
    apiClient.post<{ success: boolean; data: SupportTicket }>(
      '/vendor/support/tickets',
      data,
    ),

  getSupportTicketDetail: (ticketId: string) =>
    apiClient.get<{ success: boolean; data: SupportTicket }>(
      `/vendor/support/tickets/${ticketId}`,
    ),

  replySupportTicket: (
    ticketId: string,
    body: string,
    clientMessageId?: string,
  ) =>
    apiClient.post<{ success: boolean; data: SupportTicketMessage }>(
      `/vendor/support/tickets/${ticketId}/messages`,
      {
        body,
        ...(clientMessageId ? { clientMessageId } : {}),
      },
    ),

  closeSupportTicket: (ticketId: string) =>
    apiClient.patch<{ success: boolean; data: SupportTicket }>(
      `/vendor/support/tickets/${ticketId}/close`,
      {},
    ),

  getAvailabilityOverrides: (
    businessId: string,
    params?: { serviceId?: string; from?: string; to?: string },
  ) =>
    apiClient.get<{ success: boolean; data: ServiceAvailabilityOverride[] }>(
      `/vendor/businesses/${businessId}/availability-overrides`,
      params ? { params } : undefined,
    ),

  upsertAvailabilityOverride: (
    businessId: string,
    data: {
      serviceId?: string | null;
      startDate: string;
      endDate?: string;
      inclusiveEnd?: boolean;
      isBlocked?: boolean;
      priceOverrideMinor?: number | null;
      unitsAvailableOverride?: number | null;
      note?: string | null;
    },
  ) =>
    apiClient.post<{ success: boolean; data: ServiceAvailabilityOverride }>(
      `/vendor/businesses/${businessId}/availability-overrides`,
      data,
    ),

  deleteAvailabilityOverride: (overrideId: string) =>
    apiClient.delete<{ success: boolean }>(
      `/vendor/availability-overrides/${overrideId}`,
    ),
};

export const vendorApi = {
  ...localVendorApi,
  getMe: localVendorApi.getProfile,
  switchSession: localVendorApi.activateBusinessMode,
  getOrganization: async (): Promise<VendorOrganizationPortfolio> => {
    const res = await localVendorApi.getOrganization();
    return unwrap(res);
  },
  updateOrganization: async (
    data: Partial<VendorOrganizationPortfolio>,
  ): Promise<VendorOrganizationPortfolio> => {
    const res = await localVendorApi.updateOrganization(data);
    return unwrap(res);
  },
  createBusiness: async (
    data: Partial<Business> & Record<string, unknown>,
  ): Promise<Business> => {
    const res = await localVendorApi.createBusiness(data);
    return unwrap(res);
  },
  getBusinessById: async (id: string): Promise<Business> => {
    const res = await localVendorApi.getBusinessById(id);
    return unwrap(res);
  },
  updateBusiness: async (
    id: string,
    data: Partial<Business> & Record<string, unknown>,
  ): Promise<Business> => {
    const res = await localVendorApi.updateBusiness(id, data);
    return unwrap(res);
  },
  getBusinessOverview: localVendorApi.getOverview,
  checkCompleteness: localVendorApi.getCompleteness,
  submitVerification: (
    businessId: string,
    documents: VerificationDocumentInput[],
    enforceRequiredDocs = true,
  ) =>
    localVendorApi.requestVerification(
      businessId,
      documents,
      enforceRequiredDocs,
    ),
  reviewBookingRequest: async (
    requestId: string,
    action: 'accept' | 'decline' | 'confirm' | 'complete' | 'cancel',
    reason?: string,
  ): Promise<BookingRequest> => {
    const statusMap: Record<typeof action, VendorStatusActionInput> = {
      accept: 'ACCEPTED',
      decline: 'DECLINED',
      confirm: 'CONFIRMED',
      complete: 'COMPLETED',
      cancel: 'CANCELLED',
    };
    const res = await localVendorApi.updateBookingRequestStatus(
      requestId,
      statusMap[action],
      reason,
    );
    return unwrap(res) as BookingRequest;
  },
  acceptBookingRequest: (requestId: string) =>
    vendorApi.reviewBookingRequest(requestId, 'accept'),
  declineBookingRequest: (requestId: string, reason?: string) =>
    vendorApi.reviewBookingRequest(
      requestId,
      'decline',
      reason || 'Dates unavailable',
    ),
  getInboxMessages: localVendorApi.getConversationMessages,
  sendInboxMessage: localVendorApi.sendConversationMessage,
  markInboxRead: localVendorApi.markConversationRead,
  getWallet: async (): Promise<VendorWalletSummary> => {
    const res = await localVendorApi.getWallet();
    return unwrap(res);
  },
  getLedger: async (
    page = 1,
    limit = 25,
  ): Promise<{
    items: VendorWalletLedgerEntry[];
    pagination: { page: number; limit: number; total: number; totalPages: number };
  }> => {
    const res = await localVendorApi.getLedger(page, limit);
    return unwrap(res);
  },
  getGstStatements: async (params?: {
    from?: string;
    to?: string;
  }): Promise<VendorGstStatement> => {
    const res = await localVendorApi.getGstStatements(params);
    return unwrap(res);
  },
};

export { APIError };
