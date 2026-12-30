import apiClient, { fetchClient, type RegionCode } from './client';
import {
  BusinessIssueTypeSchema,
  ReportBusinessPayloadSchema,
  TravelerBookingsEnvelopeSchema,
  normalizePaginationMeta,
  validateContract,
} from './schemas';
import type {
  BookingCheckoutResult,
  BookingRequest,
  Business,
  BusinessConversation,
  BusinessMessage,
  BusinessOffer,
  BusinessReview,
  BusinessService,
  InventoryHold,
  Reservation,
  ReviewSummary,
  ServiceTimeSlot,
  VendorOrganizationPortfolio,
} from '@/types/local.types';

const SAVED_VENUES_KEY = 'wakeru_saved_venues_v1';

function unwrap<T>(res: { data?: T } | T): T {
  if (res && typeof res === 'object' && 'data' in res && res.data !== undefined) {
    return res.data;
  }
  return res as T;
}

export const localDiscoverApi = {
  getNearbyBusinesses: (
    lat: number,
    lng: number,
    radius?: number,
    category?: string,
    regionCode?: RegionCode,
    signal?: AbortSignal,
  ) =>
    apiClient.get<{ success: boolean; data: Business[] }>(
      '/discover/businesses/nearby',
      {
        params: {
          lat: String(lat),
          lng: String(lng),
          radiusKm: String(radius || 15),
          category: category || undefined,
        },
        regionCode, signal, cache: 'no-store', skipRetry: true,
      },
    ),

  getDestinationBusinesses: (
    city: string,
    country: string,
    category?: string,
    regionCode?: RegionCode,
    signal?: AbortSignal,
  ) =>
    apiClient.get<{ success: boolean; data: Business[] }>(
      '/discover/businesses/destination',
      { params: { city, country, category }, regionCode, signal, cache: 'no-store', skipRetry: true },
    ),

  compareBusinesses: (ids: string) =>
    apiClient.get<{ success: boolean; data: Business[] }>(
      '/discover/businesses/compare',
      { params: { ids } },
    ),

  getBusinessDetail: (id: string) =>
    apiClient.get<{ success: boolean; data: Business }>(
      `/discover/businesses/${id}`,
    ),

  getOrganizationPortfolio: (slug: string) =>
    apiClient.get<{ success: boolean; data: VendorOrganizationPortfolio }>(
      `/discover/org/${encodeURIComponent(slug)}`,
    ),

  getServiceTimeSlots: (
    serviceId: string,
    params?: { from?: string; to?: string },
  ) =>
    apiClient.get<{ success: boolean; data: ServiceTimeSlot[] }>(
      `/discover/services/${serviceId}/time-slots`,
      params ? { params } : undefined,
    ),

  createServiceHold: (
    serviceId: string,
    payload: {
      businessId?: string;
      schedulingMode?: string;
      startAt: string;
      endAt: string;
      slotId?: string;
      quantity?: number;
      ttlMinutes?: number;
      idempotencyKey?: string;
    },
    regionCode?: RegionCode,
  ) =>
    apiClient.post<{ success: boolean; data: InventoryHold }>(
      `/discover/services/${serviceId}/holds`,
      payload,
      {regionCode,skipRetry:true,...(payload.idempotencyKey?{idempotencyKey:payload.idempotencyKey}:{})},
    ),

  releaseServiceHold: (holdId: string) =>
    apiClient.delete<{ success: boolean; data?: InventoryHold }>(
      `/discover/holds/${holdId}`,
    ),

  checkoutBooking: (
    bookingRequestId: string,
    payload: {
      paymentMode: 'ONLINE_ESCROW' | 'PAY_AT_HOST';
      idempotencyKey?: string;
    },
  ) =>
    apiClient.post<{ success: boolean; data: BookingCheckoutResult }>(
      `/discover/bookings/${bookingRequestId}/checkout`,
      payload,
      payload.idempotencyKey
        ? { idempotencyKey: payload.idempotencyKey }
        : undefined,
    ),

  notifySandboxPaymentWebhook: (
    provider: 'razorpay' | 'stripe',
    payload: Record<string, unknown>,
  ) =>
    apiClient.post<{ success: boolean; data?: Record<string, unknown> }>(
      provider === 'stripe'
        ? '/discover/payments/webhook/stripe'
        : '/discover/payments/webhook',
      payload,
    ),

  getBusinessServices: (id: string) =>
    apiClient.get<{ success: boolean; data: BusinessService[] }>(
      `/discover/businesses/${id}/services`,
    ),

  getBusinessOffers: (id: string) =>
    apiClient.get<{ success: boolean; data: BusinessOffer[] }>(
      `/discover/businesses/${id}/offers`,
    ),

  getBusinessReviews: (id: string) =>
    apiClient.get<{ success: boolean; data: BusinessReview[] }>(
      `/discover/businesses/${id}/reviews`,
    ),

  getReviewsSummary: (id: string) =>
    apiClient.get<{ success: boolean; data: ReviewSummary }>(
      `/discover/businesses/${id}/reviews/summary`,
    ),

  recordInteraction: (
    id: string,
    type: 'call' | 'whatsapp' | 'directions' | 'view' | 'enquiry' | 'click' | 'save' | 'share',
  ) =>
    apiClient.post<{ success: boolean }>(
      `/discover/businesses/${id}/interactions`,
      { type, interactionType: type },
    ),

  reportBusiness: (
    id: string,
    issueTypeOrReason: string,
    details?: string,
  ) => {
    const normalizedLower = String(issueTypeOrReason || '').trim().toLowerCase();
    const mappedIssueType = BusinessIssueTypeSchema.safeParse(normalizedLower).success
      ? (normalizedLower as 'fake_info' | 'closed' | 'inappropriate' | 'other')
      : normalizedLower.includes('fake') || normalizedLower.includes('scam')
        ? 'fake_info'
        : normalizedLower.includes('closed')
          ? 'closed'
          : normalizedLower.includes('inappropriate') || normalizedLower.includes('spam')
            ? 'inappropriate'
            : 'other';
    const payload = validateContract(
      ReportBusinessPayloadSchema,
      {
        issueType: mappedIssueType,
        ...(details?.trim()
          ? { details: details.trim() }
          : mappedIssueType === 'other' && issueTypeOrReason.trim()
            ? { details: issueTypeOrReason.trim() }
            : {}),
      },
      `POST /discover/businesses/${id}/report`,
    );
    return apiClient.post<{ success: boolean }>(
      `/discover/businesses/${id}/report`,
      payload,
    );
  },

  checkAvailability: (
    businessId: string,
    params: {
      serviceId?: string;
      checkIn: string;
      checkOut?: string;
      unitsNeeded?: number;
    },
    regionCode?: RegionCode,
  ) =>
    apiClient.get<{
      success: boolean;
      data: {
        businessId: string;
        serviceId: string;
        serviceName?: string;
        available: boolean;
        availableUnits: number;
        totalInventory: number;
        bookedUnits: number;
        startAt: string;
        endAt: string;
      };
    }>(`/discover/businesses/${businessId}/availability`, { params, regionCode, cache:'no-store',skipRetry:true }),

  createBookingRequest: (
    businessId: string,
    payload: {
      serviceId?: string;
      bookingDate: string;
      checkInDate?: string;
      checkOutDate?: string;
      guestCount?: number;
      unitsCount?: number;
      tripId?: string;
      notes?: string;
      idempotencyKey?: string;
      holdId?: string;
      blueprintId?: string;
      paymentMode?: 'ONLINE_ESCROW' | 'PAY_AT_HOST';
      customInputs?: Record<string, unknown>;
    },
    regionCode?: RegionCode,
  ) => {
    const cleanBody: Record<string, unknown> = {
      bookingDate: payload.bookingDate,
      guestCount: Number(payload.guestCount) || 1,
      unitsCount: Number(payload.unitsCount) || 1,
    };
    if (payload.serviceId) cleanBody.serviceId = payload.serviceId;
    if (payload.checkInDate) cleanBody.checkInDate = payload.checkInDate;
    if (payload.checkOutDate) cleanBody.checkOutDate = payload.checkOutDate;
    if (payload.tripId) cleanBody.tripId = payload.tripId;
    if (payload.notes) cleanBody.notes = payload.notes;
    if (payload.holdId) cleanBody.holdId = payload.holdId;
    if (payload.blueprintId) cleanBody.blueprintId = payload.blueprintId;
    if (payload.paymentMode) cleanBody.paymentMode = payload.paymentMode;
    if (payload.customInputs) cleanBody.customInputs = payload.customInputs;
    if (payload.idempotencyKey) {
      cleanBody.idempotencyKey = payload.idempotencyKey;
    }

    return apiClient.post<{ success: boolean; data: BookingRequest }>(
      `/discover/businesses/${businessId}/booking-requests`,
      cleanBody,
      {regionCode,skipRetry:true,...(payload.idempotencyKey?{idempotencyKey:payload.idempotencyKey}:{})},
    );
  },

  cancelBookingRequest: (requestId: string, reason?: string) =>
    apiClient.post<{ success: boolean; data?: BookingRequest }>(
      `/discover/booking-requests/${requestId}/cancel`,
      reason ? { reason } : {},
      { skipRetry: true },
    ),

  getTravelerBookings: async (params?: {
    status?: string;
    page?: number;
    limit?: number;
  }) => {
    const res = await apiClient.get<{
      success: boolean;
      data:
        | BookingRequest[]
        | { bookings: BookingRequest[]; pagination?: Record<string, unknown> };
      pagination?: Record<string, unknown>;
    }>('/discover/traveler/bookings', params ? { params } : undefined);
    const validated = validateContract(
      TravelerBookingsEnvelopeSchema,
      res.data ?? [],
      'GET /discover/traveler/bookings',
    );
    const items = Array.isArray(validated)
      ? (validated as unknown as BookingRequest[])
      : ((validated.bookings ?? validated.items ?? []) as unknown as BookingRequest[]);
    return {
      ...res,
      data: items,
      pagination: Array.isArray(validated)
        ? normalizePaginationMeta(res.pagination, items.length)
        : normalizePaginationMeta(validated.pagination ?? res.pagination, items.length),
    };
  },

  getTravelerBookingDetail: (id: string) =>
    apiClient.get<{ success: boolean; data: BookingRequest }>(
      `/discover/traveler/bookings/${id}`,
    ),

  getTravelerBookingPaymentStatus: (id:string) =>
    apiClient.get<{success:boolean;data:unknown}>(`/discover/traveler/bookings/${encodeURIComponent(id)}/payment-status`,{skipRetry:true}),

  getTravelerReservationDetail: (id: string) =>
    apiClient.get<{ success: boolean; data: Reservation }>(
      `/discover/traveler/reservations/${id}`,
    ),

  createReview: (
    businessId: string,
    payload: {
      rating: number;
      comment?: string;
      provenance:
        | 'VERIFIED_BOOKING'
        | 'VERIFIED_SERVICE'
        | 'VERIFIED_STAY'
        | 'DIRECT';
      reservationId?: string;
    },
  ) =>
    apiClient.post<{ success: boolean; data: BusinessReview }>(
      `/discover/businesses/${businessId}/reviews`,
      payload,
    ),

  reportReview: (reviewId: string, reason: string) =>
    apiClient.post<{ success: boolean }>(
      `/discover/reviews/${reviewId}/report`,
      { reason },
    ),

  recordAdEvent: (
    campaignId: string,
    type: 'impression' | 'click' | 'view' | 'business_view',
    meta?: {
      businessId?: string;
      placement?:
        | 'trip_local_feed'
        | 'trip_local_map'
        | 'trip_destination_page'
        | 'sponsored_business_card'
        | 'analytics_sponsor'
        | 'discovery_page'
        | 'organic';
      sessionId?: string;
      servingToken?: string;
      tripContext?: string;
    },
  ) =>
    apiClient.post<{ success: boolean }>('/discover/events', {
      eventType: type,
      placement: meta?.placement || 'discovery_page',
      businessId: meta?.businessId || campaignId,
      campaignId,
      sessionId: meta?.sessionId,
      servingToken: meta?.servingToken,
      tripContext: meta?.tripContext,
    }),

  getEligibleCampaigns: (category?: string, city?: string) =>
    apiClient.get<{
      success: boolean;
      data: Array<Record<string, unknown>>;
    }>('/discover/campaigns/eligible', {
      params: { category, city },
    }),

  getConversations: () =>
    apiClient.get<{ success: boolean; data: BusinessConversation[] }>(
      '/discover/traveler/conversations',
    ),

  startConversation: (
    businessId: string,
    payload?: { message?: string; bookingRequestId?: string },
  ) =>
    apiClient.post<{
      success: boolean;
      data: {
        conversation: BusinessConversation;
        message?: BusinessMessage | null;
      };
    }>(`/discover/businesses/${businessId}/conversations`, payload || {}),

  getConversationMessages: (conversationId: string) =>
    apiClient.get<{
      success: boolean;
      data: { conversation: BusinessConversation; messages: BusinessMessage[] };
    }>(`/discover/traveler/conversations/${conversationId}/messages`),

  sendConversationMessage: (
    conversationId: string,
    body: string,
    bookingRequestId?: string,
  ) =>
    apiClient.post<{
      success: boolean;
      data: { conversation: BusinessConversation; message: BusinessMessage };
    }>(`/discover/traveler/conversations/${conversationId}/messages`, {
      body,
      ...(bookingRequestId ? { bookingRequestId } : {}),
    }),
};

export const discoveryApi = {
  ...localDiscoverApi,
  getBusinessDetail: async (id: string): Promise<Business> => {
    const res = await fetchClient<{ data: Business }>(
      `/discover/businesses/${id}`,
    );
    return unwrap<Business>(res);
  },
  getOrganizationPortfolio: async (
    slug: string,
  ): Promise<VendorOrganizationPortfolio> => {
    const res = await fetchClient<{ data: VendorOrganizationPortfolio }>(
      `/discover/org/${encodeURIComponent(slug)}`,
    );
    return unwrap<VendorOrganizationPortfolio>(res);
  },
  createServiceHold: (
    serviceId: string,
    payload: {
      businessId?: string;
      schedulingMode?: string;
      startAt: string;
      endAt: string;
      slotId?: string;
      quantity?: number;
      ttlMinutes?: number;
    },
    idempotencyKey?: string,
  ) =>
    localDiscoverApi.createServiceHold(serviceId, {
      ...payload,
      idempotencyKey,
    }),
  createBookingRequest: async (
    businessId: string,
    payload: {
      serviceId?: string;
      bookingDate: string;
      checkInDate?: string;
      checkOutDate?: string;
      guestCount?: number;
      unitsCount?: number;
      tripId?: string;
      notes?: string;
      holdId?: string;
      blueprintId?: string;
      paymentMode?: 'ONLINE_ESCROW' | 'PAY_AT_HOST';
      customInputs?: Record<string, unknown>;
    },
    idempotencyKey?: string,
  ): Promise<BookingRequest> => {
    const res = await localDiscoverApi.createBookingRequest(businessId, {
      ...payload,
      idempotencyKey,
    });
    return unwrap<BookingRequest>(res);
  },
  getBookingDetail: async (id: string): Promise<BookingRequest> => {
    const res = await localDiscoverApi.getTravelerBookingDetail(id);
    return unwrap<BookingRequest>(res);
  },
  getReservationDetail: async (id: string): Promise<Reservation> => {
    const res = await localDiscoverApi.getTravelerReservationDetail(id);
    return unwrap<Reservation>(res);
  },
  getBusinessReviewsSummary: (id: string) =>
    localDiscoverApi.getReviewsSummary(id),
  createReview: async (
    businessId: string,
    payload: {
      rating: number;
      comment?: string;
      provenance:
        | 'VERIFIED_BOOKING'
        | 'VERIFIED_SERVICE'
        | 'VERIFIED_STAY'
        | 'DIRECT';
      reservationId?: string;
    },
    _idempotencyKey?: string,
  ): Promise<BusinessReview> => {
    void _idempotencyKey;
    const res = await localDiscoverApi.createReview(businessId, payload);
    return unwrap<BusinessReview>(res);
  },
  getSavedVenueIds: (): string[] => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(SAVED_VENUES_KEY);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.filter((id): id is string => typeof id === 'string');
        }
      }
    } catch {
      // ignore storage errors
    }
    return [];
  },
  toggleSaveVenue: (venueId: string): boolean => {
    if (typeof window === 'undefined') return false;
    const current = discoveryApi.getSavedVenueIds();
    const isSaved = !current.includes(venueId);
    const updated = isSaved
      ? [venueId, ...current]
      : current.filter((id) => id !== venueId);
    localStorage.setItem(SAVED_VENUES_KEY, JSON.stringify(updated));
    return isSaved;
  },
};
