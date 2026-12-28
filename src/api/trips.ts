import apiClient, { ApiResponse, type RequestOptions } from './client';
import { IStop, ITrip, ITripMember } from '@/types/trip.types';
import type {
  IActivationValidation,
  IBudgetAnalysis,
  IChecklistItem,
  IContact,
  IDocumentDetail,
  IFlightDetail,
  IItineraryActivity,
  IPlanningProgressResponse,
  ITravelPlan,
  ITripSummaryResponse,
} from '@/types/travelPlan.types';

export interface TripsQueryParams {
  page?: number;
  limit?: number;
  status?: string;
  search?: string;
  searchName?: string;
  searchUser?: string;
  archived?: boolean;
  includeArchived?: boolean;
  dateRange?: string;
  view?: 'summary' | 'full';
  includeStats?: 'true' | 'false';
  [key: string]: string | number | boolean | undefined;
}

export const tripsApi = {
  getTemplates: async (): Promise<
    ApiResponse<{ templates: Array<Record<string, unknown>> }>
  > => {
    return apiClient.get('/trips/templates');
  },

  createFromTemplate: async (
    template: string,
    data: Record<string, unknown>,
  ): Promise<ApiResponse<{ trip: ITrip }>> => {
    return apiClient.post(`/trips/template/${template}`, data);
  },

  create: async (
    data: Partial<ITrip> & Record<string, unknown>,
  ): Promise<ApiResponse<{ trip: ITrip }>> => {
    return apiClient.post('/trips', data);
  },

  getMyTrips: async (
    params?: TripsQueryParams,
  ): Promise<
    ApiResponse<{
      trips: ITrip[];
      pagination: {
        totalCount: number;
        totalPages: number;
        page: number;
        limit: number;
      };
      stats?: {
        activeTripsCount: number;
        totalSpentBase: number;
        totalCountries: number;
        totalTravelers: number;
      };
    }>
  > => {
    return apiClient.get('/trips', { params });
  },

  getTrip: async (tripId: string): Promise<ApiResponse<{ trip: ITrip }>> => {
    return apiClient.get(`/trips/${tripId}`);
  },

  updateTrip: async (
    tripId: string,
    data: Partial<ITrip> & Record<string, unknown>,
  ): Promise<ApiResponse<{ trip: ITrip }>> => {
    return apiClient.patch(`/trips/${tripId}`, data);
  },

  archiveTrip: async (tripId: string): Promise<ApiResponse<void>> => {
    return apiClient.delete(`/trips/${tripId}`);
  },

  unarchiveTrip: async (tripId: string): Promise<ApiResponse<void>> => {
    return apiClient.post(`/trips/${tripId}/unarchive`);
  },

  deleteTripPermanent: async (tripId: string): Promise<ApiResponse<void>> => {
    return apiClient.delete(`/trips/${tripId}/permanent`);
  },

  getSpendReconciliation: async (tripId: string): Promise<ApiResponse<{ reconciliation: unknown }>> => {
    return apiClient.get(`/trips/${encodeURIComponent(tripId)}/spend-reconciliation`);
  },

  getTripSummary: async (
    tripId: string,
  ): Promise<ApiResponse<{ summary: Record<string, unknown> }>> => {
    return apiClient.get(`/trips/${tripId}/summary`);
  },

  getInsights: async (
    tripId: string,
  ): Promise<ApiResponse<Record<string, unknown>>> => {
    return apiClient.get(`/trips/${tripId}/insights`);
  },

  getTripStory: async (
    tripId: string,
  ): Promise<ApiResponse<{ story: Record<string, unknown> }>> => {
    return apiClient.get(`/trips/${tripId}/story`);
  },

  addStop: async (
    tripId: string,
    data: Partial<IStop> & Record<string, unknown>,
  ): Promise<ApiResponse<{ stop: IStop; trip: ITrip }>> => {
    return apiClient.post(`/trips/${tripId}/stops`, data);
  },

  updateStop: async (
    tripId: string,
    stopId: string,
    data: Partial<IStop> & Record<string, unknown>,
  ): Promise<ApiResponse<{ stop: IStop }>> => {
    return apiClient.patch(`/trips/${tripId}/stops/${stopId}`, data);
  },

  updateStopRate: async (
    tripId: string,
    stopId: string,
    data: { currentExchangeRate?: number; rate?: number; exchangeRate?: number },
  ): Promise<ApiResponse<{ stop: IStop }>> => {
    const numericRate =
      data.currentExchangeRate ?? data.exchangeRate ?? data.rate;
    return apiClient.patch(`/trips/${tripId}/stops/${stopId}/rate`, {
      ...data,
      ...(typeof numericRate === 'number'
        ? { currentExchangeRate: numericRate }
        : {}),
    });
  },

  reorderStops: async (
    tripId: string,
    stopIds: string[],
  ): Promise<ApiResponse<{ stops: IStop[] }>> => {
    return apiClient.patch(`/trips/${tripId}/stops/reorder`, { stopIds });
  },

  deleteStop: async (
    tripId: string,
    stopId: string,
  ): Promise<ApiResponse<void>> => {
    return apiClient.delete(`/trips/${tripId}/stops/${stopId}`);
  },

  getMembers: async (
    tripId: string,
  ): Promise<ApiResponse<{ members: ITripMember[] }>> => {
    return apiClient.get(`/trips/${tripId}/members`);
  },

  addMember: async (
    tripId: string,
    userId: string,
    role = 'member',
  ): Promise<ApiResponse<{ trip: ITrip }>> => {
    return apiClient.post(`/trips/${tripId}/members`, { userId, role });
  },

  updateMemberRole: async (
    tripId: string,
    userId: string,
    role: string,
  ): Promise<ApiResponse<void>> => {
    return apiClient.patch(`/trips/${tripId}/members/${userId}/role`, { role });
  },

  transferOwnership: async (
    tripId: string,
    newOwnerUserId: string,
  ): Promise<ApiResponse<{ trip: ITrip }>> => {
    return apiClient.post(`/trips/${tripId}/transfer-ownership`, {
      newOwnerUserId,
    });
  },

  removeMember: async (
    tripId: string,
    userId: string,
  ): Promise<ApiResponse<void>> => {
    return apiClient.delete(`/trips/${tripId}/members/${userId}`);
  },

  getTripPreview: async (
    inviteCode: string,
  ): Promise<ApiResponse<{ trip: Partial<ITrip> }>> => {
    return apiClient.get(`/trips/join/${inviteCode}`);
  },

  joinTrip: async (
    inviteCode: string,
  ): Promise<
    ApiResponse<{
      joinRequest?: Record<string, unknown>;
      trip?: ITrip;
      tripId?: string;
      status?: string;
    }>
  > => {
    return apiClient.post(`/trips/join/${inviteCode}`);
  },

  generateInvite: async (
    tripId: string,
    expiresInDays?: number,
  ): Promise<
    ApiResponse<{ inviteCode: string; expiresAt: string; joinUrl: string }>
  > => {
    return apiClient.post(`/trips/${tripId}/invite/generate`, {
      expiresInDays,
    });
  },

  revokeInvite: async (tripId: string): Promise<ApiResponse<void>> => {
    return apiClient.delete(`/trips/${tripId}/invite`);
  },

  getPendingJoinRequests: async (
    tripId: string,
  ): Promise<ApiResponse<{ requests: Array<Record<string, unknown>>; count: number }>> => {
    return apiClient.get(`/trips/${tripId}/join-requests`);
  },

  approveJoinRequest: async (
    tripId: string,
    requestId: string,
  ): Promise<ApiResponse<{ trip: ITrip }>> => {
    return apiClient.post(
      `/trips/${tripId}/join-requests/${requestId}/approve`,
    );
  },

  rejectJoinRequest: async (
    tripId: string,
    requestId: string,
  ): Promise<ApiResponse<void>> => {
    return apiClient.post(`/trips/${tripId}/join-requests/${requestId}/reject`);
  },

  getAdminJoinRequests: async (): Promise<
    ApiResponse<{ requests: Array<Record<string, unknown>>; count: number }>
  > => {
    return apiClient.get('/trips/join-requests/all');
  },

  getTravelPlan: async (
    tripId: string,
    params?: { sections?: string },
    options?: Pick<RequestOptions, 'signal' | 'regionCode' | 'skipAuthRefresh' | 'skipRetry'>,
  ): Promise<ApiResponse<ITravelPlan | { plan: ITravelPlan }>> => {
    return apiClient.get(`/trips/${tripId}/plan`, { params, ...options });
  },

  getTravelPlanSection: async (
    tripId: string,
    section: string,
  ): Promise<ApiResponse<ITravelPlan | { plan: ITravelPlan }>> => {
    return apiClient.get(`/trips/${tripId}/plan/section/${section}`);
  },

  getTravelPlanOverview: async (
    tripId: string,
  ): Promise<ApiResponse<ITravelPlan | { plan: ITravelPlan }>> => {
    return apiClient.get(`/trips/${tripId}/plan/overview`);
  },

  updateTravelPlan: async (
    tripId: string,
    data: Partial<ITravelPlan> & Record<string, unknown>,
  ): Promise<ApiResponse<ITravelPlan | { plan: ITravelPlan }>> => {
    return apiClient.patch(`/trips/${tripId}/plan`, data);
  },

  updatePlanSection: async (
    tripId: string,
    section: string,
    data: Record<string, unknown>,
  ): Promise<ApiResponse<ITravelPlan | { plan: ITravelPlan }>> => {
    return apiClient.patch(`/trips/${tripId}/plan/section/${section}`, data);
  },

  getBudgetAnalysis: async (
    tripId: string,
  ): Promise<ApiResponse<IBudgetAnalysis>> => {
    return apiClient.get(`/trips/${tripId}/plan/budget`);
  },

  updateBudget: async (
    tripId: string,
    data: Record<string, unknown>,
  ): Promise<ApiResponse<ITravelPlan | { plan: ITravelPlan }>> => {
    return apiClient.patch(`/trips/${tripId}/plan/budget`, data);
  },

  getUrgentChecklist: async (
    tripId: string,
  ): Promise<ApiResponse<IChecklistItem[]>> => {
    return apiClient.get(`/trips/${tripId}/plan/checklist/urgent`);
  },

  addChecklistItem: async (
    tripId: string,
    data: Record<string, unknown>,
  ): Promise<ApiResponse<ITravelPlan | { plan: ITravelPlan }>> => {
    return apiClient.post(`/trips/${tripId}/plan/checklist`, data);
  },

  updateChecklistItem: async (
    tripId: string,
    itemId: string,
    data: Record<string, unknown>,
  ): Promise<ApiResponse<ITravelPlan | { plan: ITravelPlan }>> => {
    return apiClient.patch(`/trips/${tripId}/plan/checklist/${itemId}`, data);
  },

  toggleChecklistItem: async (
    tripId: string,
    itemId: string,
  ): Promise<ApiResponse<ITravelPlan | { plan: ITravelPlan }>> => {
    return apiClient.patch(`/trips/${tripId}/plan/checklist/${itemId}/toggle`);
  },

  deleteChecklistItem: async (
    tripId: string,
    itemId: string,
  ): Promise<ApiResponse<ITravelPlan | { plan: ITravelPlan }>> => {
    return apiClient.delete(`/trips/${tripId}/plan/checklist/${itemId}`);
  },

  generateItinerary: async (
    tripId: string,
    expectedVersion: number,
  ): Promise<ApiResponse<ITravelPlan | { plan: ITravelPlan }>> => {
    return apiClient.post(`/trips/${tripId}/plan/itinerary/generate`, { expectedVersion }, { skipRetry: true, skipAuthRefresh: true });
  },

  linkManualBooking: async (
    tripId: string,
    data: import('@/lib/atomicPlannerBookingLink').AtomicBookingLinkBody,
    options?: Pick<RequestOptions, 'regionCode' | 'skipAuthRefresh' | 'skipRetry' | 'idempotencyKey' | 'headers'>,
  ): Promise<ApiResponse<unknown>> => {
    return apiClient.post(`/trips/${encodeURIComponent(tripId)}/plan/itinerary/booking-links`, data, options);
  },

  addItineraryDay: async (
    tripId: string,
    data: Record<string, unknown> & { expectedVersion: number },
    options?: Pick<RequestOptions, 'regionCode' | 'skipAuthRefresh' | 'skipRetry' | 'idempotencyKey' | 'headers'>,
  ): Promise<ApiResponse<ITravelPlan | { plan: ITravelPlan }>> => {
    return apiClient.post(`/trips/${tripId}/plan/itinerary`, data, { ...options, skipRetry: true, skipAuthRefresh: true });
  },

  updateItineraryDay: async (
    tripId: string,
    dayId: string,
    data: Record<string, unknown> & { expectedVersion: number },
    options?: Pick<RequestOptions, 'regionCode' | 'skipAuthRefresh' | 'skipRetry' | 'idempotencyKey' | 'headers'>,
  ): Promise<ApiResponse<ITravelPlan | { plan: ITravelPlan }>> => {
    return apiClient.patch(`/trips/${tripId}/plan/itinerary/${dayId}`, data, { ...options, skipRetry: true, skipAuthRefresh: true });
  },

  moveItineraryActivity: async (
    tripId: string,
    dayId: string,
    activityId: string,
    targetDayId: string,
    expectedVersion: number,
    idempotencyKey: string,
  ): Promise<ApiResponse<{ activity: IItineraryActivity; saved: boolean; version: number }>> => {
    return apiClient.post(
      `/trips/${encodeURIComponent(tripId)}/plan/itinerary/${encodeURIComponent(dayId)}/activities/${encodeURIComponent(activityId)}/move`,
      {targetDayId, expectedVersion},
      {idempotencyKey},
    );
  },

  deleteItineraryDay: async (
    tripId: string,
    dayId: string,
    expectedVersion: number,
  ): Promise<ApiResponse<ITravelPlan | { plan: ITravelPlan }>> => {
    return apiClient.delete(`/trips/${tripId}/plan/itinerary/${dayId}`, { params: { expectedVersion }, skipRetry: true, skipAuthRefresh: true });
  },

  getUpcomingFlights: async (
    tripId: string,
  ): Promise<ApiResponse<IFlightDetail[]>> => {
    return apiClient.get(`/trips/${tripId}/plan/flights/upcoming`);
  },

  addFlight: async (
    tripId: string,
    data: Record<string, unknown>,
  ): Promise<ApiResponse<ITravelPlan | { plan: ITravelPlan }>> => {
    return apiClient.post(`/trips/${tripId}/plan/flights`, data);
  },

  updateFlight: async (
    tripId: string,
    flightId: string,
    data: Record<string, unknown>,
  ): Promise<ApiResponse<ITravelPlan | { plan: ITravelPlan }>> => {
    return apiClient.patch(`/trips/${tripId}/plan/flights/${flightId}`, data);
  },

  deleteFlight: async (
    tripId: string,
    flightId: string,
  ): Promise<ApiResponse<ITravelPlan | { plan: ITravelPlan }>> => {
    return apiClient.delete(`/trips/${tripId}/plan/flights/${flightId}`);
  },

  addAccommodation: async (
    tripId: string,
    data: Record<string, unknown>,
  ): Promise<ApiResponse<ITravelPlan | { plan: ITravelPlan }>> => {
    return apiClient.post(`/trips/${tripId}/plan/accommodations`, data);
  },

  updateAccommodation: async (
    tripId: string,
    accommodationId: string,
    data: Record<string, unknown>,
  ): Promise<ApiResponse<ITravelPlan | { plan: ITravelPlan }>> => {
    return apiClient.patch(
      `/trips/${tripId}/plan/accommodations/${accommodationId}`,
      data,
    );
  },

  deleteAccommodation: async (
    tripId: string,
    accommodationId: string,
  ): Promise<ApiResponse<ITravelPlan | { plan: ITravelPlan }>> => {
    return apiClient.delete(
      `/trips/${tripId}/plan/accommodations/${accommodationId}`,
    );
  },

  addTransport: async (
    tripId: string,
    data: Record<string, unknown>,
  ): Promise<ApiResponse<ITravelPlan | { plan: ITravelPlan }>> => {
    return apiClient.post(`/trips/${tripId}/plan/transport`, data);
  },

  updateTransport: async (
    tripId: string,
    transportId: string,
    data: Record<string, unknown>,
  ): Promise<ApiResponse<ITravelPlan | { plan: ITravelPlan }>> => {
    return apiClient.patch(
      `/trips/${tripId}/plan/transport/${transportId}`,
      data,
    );
  },

  deleteTransport: async (
    tripId: string,
    transportId: string,
  ): Promise<ApiResponse<ITravelPlan | { plan: ITravelPlan }>> => {
    return apiClient.delete(`/trips/${tripId}/plan/transport/${transportId}`);
  },

  addPackingItem: async (
    tripId: string,
    data: Record<string, unknown>,
  ): Promise<ApiResponse<ITravelPlan | { plan: ITravelPlan }>> => {
    return apiClient.post(`/trips/${tripId}/plan/packing`, data);
  },

  assignPackingItem: async (
    tripId: string, categoryId: string, itemId: string,
    data: { assignedTo: string | null; expectedAssignedTo: string | null },
  ): Promise<ApiResponse<ITravelPlan | { plan: ITravelPlan }>> => {
    return apiClient.patch(`/trips/${tripId}/plan/packing/${encodeURIComponent(categoryId)}/items/${encodeURIComponent(itemId)}/assignment`, data);
  },

  togglePackingItem: async (
    tripId: string,
    categoryId: string,
    itemId: string,
  ): Promise<ApiResponse<ITravelPlan | { plan: ITravelPlan }>> => {
    return apiClient.patch(
      `/trips/${tripId}/plan/packing/${categoryId}/items/${itemId}/toggle`,
    );
  },

  deletePackingItem: async (
    tripId: string,
    categoryId: string,
    itemId: string,
  ): Promise<ApiResponse<ITravelPlan | { plan: ITravelPlan }>> => {
    return apiClient.delete(
      `/trips/${tripId}/plan/packing/${categoryId}/items/${itemId}`,
    );
  },

  initializePackingList: async (
    tripId: string,
  ): Promise<ApiResponse<ITravelPlan | { plan: ITravelPlan }>> => {
    return apiClient.post(`/trips/${tripId}/plan/packing/init`);
  },

  getExpiringDocuments: async (
    tripId: string,
  ): Promise<ApiResponse<IDocumentDetail[]>> => {
    return apiClient.get(`/trips/${tripId}/plan/documents/expiring`);
  },

  addDocument: async (
    tripId: string,
    data: Record<string, unknown>,
  ): Promise<ApiResponse<ITravelPlan | { plan: ITravelPlan }>> => {
    return apiClient.post(`/trips/${tripId}/plan/documents`, data);
  },

  verifyDocument: async (
    tripId: string,
    documentId: string,
  ): Promise<ApiResponse<ITravelPlan | { plan: ITravelPlan }>> => {
    return apiClient.patch(
      `/trips/${tripId}/plan/documents/${documentId}/verify`,
    );
  },

  getContacts: async (
    tripId: string,
  ): Promise<ApiResponse<IContact[] | { data?: IContact[] }>> => {
    return apiClient.get(`/trips/${tripId}/plan/contacts`);
  },

  addContact: async (
    tripId: string,
    data: Partial<IContact>,
  ): Promise<ApiResponse<ITravelPlan | { plan: ITravelPlan }>> => {
    return apiClient.post(`/trips/${tripId}/plan/contacts`, data);
  },

  updateContact: async (
    tripId: string,
    contactId: string,
    data: Partial<IContact>,
  ): Promise<ApiResponse<ITravelPlan | { plan: ITravelPlan }>> => {
    return apiClient.patch(`/trips/${tripId}/plan/contacts/${contactId}`, data);
  },

  deleteContact: async (
    tripId: string,
    contactId: string,
  ): Promise<ApiResponse<ITravelPlan | { plan: ITravelPlan }>> => {
    return apiClient.delete(`/trips/${tripId}/plan/contacts/${contactId}`);
  },

  setPrimaryContact: async (
    tripId: string,
    contactId: string,
    type: string,
  ): Promise<ApiResponse<ITravelPlan | { plan: ITravelPlan }>> => {
    return apiClient.patch(
      `/trips/${tripId}/plan/contacts/${contactId}/primary`,
      { type },
    );
  },

  getPlanningProgress: async (
    tripId: string,
  ): Promise<ApiResponse<IPlanningProgressResponse>> => {
    return apiClient.get(`/trips/${tripId}/plan/progress`);
  },

  getPlanSummary: async (
    tripId: string,
  ): Promise<ApiResponse<ITripSummaryResponse>> => {
    return apiClient.get(`/trips/${tripId}/plan/summary`);
  },

  validateActivation: async (
    tripId: string,
  ): Promise<ApiResponse<IActivationValidation>> => {
    return apiClient.get(`/trips/${tripId}/plan/validate-activation`);
  },

  activateTravelPlan: async (
    tripId: string,
  ): Promise<ApiResponse<{ trip: ITrip; plan: ITravelPlan }>> => {
    return apiClient.post(`/trips/${tripId}/plan/activate`);
  },

  completeTrip: async (
    tripId: string,
  ): Promise<ApiResponse<{ trip: ITrip; summary: ITripSummaryResponse }>> => {
    return apiClient.post(`/trips/${tripId}/plan/complete`);
  },
};
