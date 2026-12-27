import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { tripsApi } from '@/api/trips';
import { APIError } from '@/api/client';
import type {
  IActivationValidation,
  IBudgetAnalysis,
  IChecklistItem,
  IContact,
  IDocumentDetail,
  IFlightDetail,
  IPlanningProgressResponse,
  ITravelPlan,
  ITripSummaryResponse,
} from '@/types/travelPlan.types';
import { queryKeys } from './queryKeys';

function planKey(tripId: string) {
  return [...queryKeys.trips.detail(tripId), 'plan'] as const;
}

function unwrapTravelPlanPayload(raw: unknown): ITravelPlan | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as { plan?: ITravelPlan; data?: ITravelPlan };
  if (obj.plan && typeof obj.plan === 'object') return obj.plan;
  if (obj.data && typeof obj.data === 'object') return obj.data;
  if ('_id' in obj || 'tripId' in obj || 'itinerary' in obj) {
    return raw as ITravelPlan;
  }
  return null;
}

function unwrapDirectPayload<T>(raw: unknown): T | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw === 'object' && !Array.isArray(raw) && 'data' in (raw as Record<string, unknown>)) {
    const inner = (raw as { data?: T }).data;
    if (inner !== undefined) return inner;
  }
  return raw as T;
}

function syncPlanQueries(
  queryClient: ReturnType<typeof useQueryClient>,
  tripId: string,
  responseData: unknown,
  extraSubKeys: readonly string[] = [],
) {
  const updatedPlan = unwrapTravelPlanPayload(responseData);
  if (updatedPlan) {
    queryClient.setQueryData(planKey(tripId), updatedPlan);
  }
  void queryClient.invalidateQueries({ queryKey: planKey(tripId) });
  void queryClient.invalidateQueries({ queryKey: [...planKey(tripId), 'progress'] });
  void queryClient.invalidateQueries({ queryKey: [...planKey(tripId), 'summary'] });
  void queryClient.invalidateQueries({
    queryKey: [...planKey(tripId), 'validate-activation'],
  });
  for (const key of extraSubKeys) {
    void queryClient.invalidateQueries({ queryKey: [...planKey(tripId), key] });
  }
}

export function useTravelPlan(
  tripId: string,
  options?: { enabled?: boolean; sections?: string },
) {
  const sections = options?.sections;
  return useQuery({
    queryKey: sections ? [...planKey(tripId), sections] : planKey(tripId),
    queryFn: async (): Promise<ITravelPlan> => {
      const response = await tripsApi.getTravelPlan(
        tripId,
        sections ? { sections } : undefined,
      );
      const unwrapped = unwrapTravelPlanPayload(response.data);
      return unwrapped ?? (response.data as ITravelPlan);
    },
    enabled: Boolean(tripId) && (options?.enabled ?? true),
    staleTime: 45_000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  });
}

export function useTravelPlanOverview(
  tripId: string,
  options?: { enabled?: boolean },
) {
  return useTravelPlan(tripId, {
    enabled: options?.enabled,
    sections: 'overview,budget',
  });
}

export function useTravelPlanSection(
  tripId: string,
  section: string,
  options?: { enabled?: boolean },
) {
  return useQuery({
    queryKey: [...planKey(tripId), 'section', section],
    queryFn: async (): Promise<ITravelPlan> => {
      const response = await tripsApi.getTravelPlanSection(tripId, section);
      const unwrapped = unwrapTravelPlanPayload(response.data);
      return unwrapped ?? (response.data as ITravelPlan);
    },
    enabled: Boolean(tripId && section) && (options?.enabled ?? true),
    staleTime: 45_000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  });
}

export function useUpdateTravelPlan(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<ITravelPlan> & Record<string, unknown>) =>
      tripsApi.updateTravelPlan(tripId, data),
    onSuccess: (response) => {
      syncPlanQueries(queryClient, tripId, response.data, ['budget']);
    },
  });
}

export function useUpdatePlanSection(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      section,
      data,
    }: {
      section: string;
      data: Record<string, unknown>;
    }) => tripsApi.updatePlanSection(tripId, section, data),
    onSuccess: (response) => {
      syncPlanQueries(queryClient, tripId, response.data, ['budget']);
    },
  });
}

export function useBudgetAnalysis(tripId: string) {
  return useQuery({
    queryKey: [...planKey(tripId), 'budget'],
    queryFn: async (): Promise<IBudgetAnalysis | null> => {
      const response = await tripsApi.getBudgetAnalysis(tripId);
      return unwrapDirectPayload<IBudgetAnalysis>(response.data);
    },
    enabled: Boolean(tripId),
    staleTime: 45_000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  });
}

export function useUpdateBudget(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      tripsApi.updateBudget(tripId, data),
    onSuccess: (response) => {
      syncPlanQueries(queryClient, tripId, response.data, ['budget']);
      void queryClient.invalidateQueries({ queryKey: queryKeys.trips.detail(tripId) });
    },
  });
}

export function useUrgentChecklist(tripId: string, enabled = true) {
  return useQuery({
    queryKey: [...planKey(tripId), 'checklist-urgent'],
    queryFn: async (): Promise<IChecklistItem[]> => {
      const response = await tripsApi.getUrgentChecklist(tripId);
      const unwrapped = unwrapDirectPayload<IChecklistItem[]>(response.data);
      return Array.isArray(unwrapped) ? unwrapped : [];
    },
    enabled: Boolean(tripId) && enabled,
    staleTime: 45_000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  });
}

export function useAddChecklistItem(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      tripsApi.addChecklistItem(tripId, data),
    onSuccess: (response) => {
      syncPlanQueries(queryClient, tripId, response.data, ['checklist-urgent']);
    },
  });
}

export function useToggleChecklistItem(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (itemId: string) =>
      tripsApi.toggleChecklistItem(tripId, itemId),
    onSuccess: (response) => {
      syncPlanQueries(queryClient, tripId, response.data, ['checklist-urgent']);
    },
  });
}

export function useUpdateChecklistItem(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      itemId,
      data,
    }: {
      itemId: string;
      data: Record<string, unknown>;
    }) => tripsApi.updateChecklistItem(tripId, itemId, data),
    onSuccess: (response) => {
      syncPlanQueries(queryClient, tripId, response.data, ['checklist-urgent']);
    },
  });
}

export function useDeleteChecklistItem(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (itemId: string) =>
      tripsApi.deleteChecklistItem(tripId, itemId),
    onSuccess: (response) => {
      syncPlanQueries(queryClient, tripId, response.data, ['checklist-urgent']);
    },
  });
}

export function useAddItineraryDay(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      tripsApi.addItineraryDay(tripId, data),
    onSuccess: (response) => {
      syncPlanQueries(queryClient, tripId, response.data);
    },
  });
}

export function useUpdateItineraryDay(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      dayId,
      data,
    }: {
      dayId: string;
      data: Record<string, unknown>;
    }) => tripsApi.updateItineraryDay(tripId, dayId, data),
    onError: (error) => {
      if (error instanceof APIError && error.status === 409 && error.code === 'BOOKING_LINK_CONFLICT') {
        void queryClient.invalidateQueries({ queryKey: planKey(tripId) });
      }
    },
    onSuccess: (response) => {
      syncPlanQueries(queryClient, tripId, response.data);
    },
  });
}

export function useMoveItineraryActivity(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({dayId, activityId, targetDayId, expectedVersion, idempotencyKey}: {
      dayId: string; activityId: string; targetDayId: string; expectedVersion: number; idempotencyKey: string;
    }) => {
      const response = await tripsApi.moveItineraryActivity(tripId, dayId, activityId, targetDayId, expectedVersion, idempotencyKey);
      if (response.data?.saved !== true || !Number.isSafeInteger(response.data.version)) {
        throw new Error('The server did not confirm the move. Review the refreshed itinerary before retrying.');
      }
      return response;
    },
    // Refresh even after conflict or ambiguous network failure; never remove locally on failure.
    onSettled: async () => {
      await queryClient.invalidateQueries({queryKey: planKey(tripId)});
    },
  });
}

export function useDeleteItineraryDay(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (dayId: string) => tripsApi.deleteItineraryDay(tripId, dayId),
    onError: (error) => {
      if (error instanceof APIError && error.status === 409 && error.code === 'BOOKING_LINK_CONFLICT') {
        void queryClient.invalidateQueries({ queryKey: planKey(tripId) });
      }
    },
    onSuccess: (response) => {
      syncPlanQueries(queryClient, tripId, response.data);
    },
  });
}

export function useGenerateItinerary(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => tripsApi.generateItinerary(tripId),
    onSuccess: (response) => {
      syncPlanQueries(queryClient, tripId, response.data);
    },
  });
}

export function useUpcomingFlights(tripId: string, enabled = true) {
  return useQuery({
    queryKey: [...planKey(tripId), 'flights-upcoming'],
    queryFn: async (): Promise<IFlightDetail[]> => {
      const response = await tripsApi.getUpcomingFlights(tripId);
      const unwrapped = unwrapDirectPayload<IFlightDetail[]>(response.data);
      return Array.isArray(unwrapped) ? unwrapped : [];
    },
    enabled: Boolean(tripId) && enabled,
    staleTime: 45_000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  });
}

export function useAddFlight(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      tripsApi.addFlight(tripId, data),
    onSuccess: (response) => {
      syncPlanQueries(queryClient, tripId, response.data, ['flights-upcoming', 'budget']);
    },
  });
}

export function useUpdateFlight(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      flightId,
      data,
    }: {
      flightId: string;
      data: Record<string, unknown>;
    }) => tripsApi.updateFlight(tripId, flightId, data),
    onError: (error) => {
      if (error instanceof APIError && error.status === 409 && error.code === 'BOOKING_LINK_CONFLICT') {
        void queryClient.invalidateQueries({ queryKey: planKey(tripId) });
      }
    },
    onSuccess: (response) => {
      syncPlanQueries(queryClient, tripId, response.data, ['flights-upcoming', 'budget']);
    },
  });
}

export function useDeleteFlight(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (flightId: string) => tripsApi.deleteFlight(tripId, flightId),
    onError: (error) => {
      if (error instanceof APIError && error.status === 409 && error.code === 'BOOKING_LINK_CONFLICT') {
        void queryClient.invalidateQueries({ queryKey: planKey(tripId) });
      }
    },
    onSuccess: (response) => {
      syncPlanQueries(queryClient, tripId, response.data, ['flights-upcoming', 'budget']);
    },
  });
}

export function useAddAccommodation(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      tripsApi.addAccommodation(tripId, data),
    onSuccess: (response) => {
      syncPlanQueries(queryClient, tripId, response.data, ['budget']);
    },
  });
}

export function useUpdateAccommodation(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      accommodationId,
      data,
    }: {
      accommodationId: string;
      data: Record<string, unknown>;
    }) => tripsApi.updateAccommodation(tripId, accommodationId, data),
    onError: (error) => {
      if (error instanceof APIError && error.status === 409 && error.code === 'BOOKING_LINK_CONFLICT') {
        void queryClient.invalidateQueries({ queryKey: planKey(tripId) });
      }
    },
    onSuccess: (response) => {
      syncPlanQueries(queryClient, tripId, response.data, ['budget']);
    },
  });
}

export function useDeleteAccommodation(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (accommodationId: string) =>
      tripsApi.deleteAccommodation(tripId, accommodationId),
    onError: (error) => {
      if (error instanceof APIError && error.status === 409 && error.code === 'BOOKING_LINK_CONFLICT') {
        void queryClient.invalidateQueries({ queryKey: planKey(tripId) });
      }
    },
    onSuccess: (response) => {
      syncPlanQueries(queryClient, tripId, response.data, ['budget']);
    },
  });
}

export function useAddTransport(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      tripsApi.addTransport(tripId, data),
    onSuccess: (response) => {
      syncPlanQueries(queryClient, tripId, response.data, ['budget']);
    },
  });
}

export function useUpdateTransport(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      transportId,
      data,
    }: {
      transportId: string;
      data: Record<string, unknown>;
    }) => tripsApi.updateTransport(tripId, transportId, data),
    onError: (error) => {
      if (error instanceof APIError && error.status === 409 && error.code === 'BOOKING_LINK_CONFLICT') {
        void queryClient.invalidateQueries({ queryKey: planKey(tripId) });
      }
    },
    onSuccess: (response) => {
      syncPlanQueries(queryClient, tripId, response.data, ['budget']);
    },
  });
}

export function useDeleteTransport(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (transportId: string) =>
      tripsApi.deleteTransport(tripId, transportId),
    onError: (error) => {
      if (error instanceof APIError && error.status === 409 && error.code === 'BOOKING_LINK_CONFLICT') {
        void queryClient.invalidateQueries({ queryKey: planKey(tripId) });
      }
    },
    onSuccess: (response) => {
      syncPlanQueries(queryClient, tripId, response.data, ['budget']);
    },
  });
}

export function useAddPackingItem(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      tripsApi.addPackingItem(tripId, data),
    onSuccess: (response) => {
      syncPlanQueries(queryClient, tripId, response.data);
    },
  });
}

export function useTogglePackingItem(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      categoryId,
      itemId,
    }: {
      categoryId: string;
      itemId: string;
    }) => tripsApi.togglePackingItem(tripId, categoryId, itemId),
    onSuccess: (response) => {
      syncPlanQueries(queryClient, tripId, response.data);
    },
  });
}

export function useDeletePackingItem(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      categoryId,
      itemId,
    }: {
      categoryId: string;
      itemId: string;
    }) => tripsApi.deletePackingItem(tripId, categoryId, itemId),
    onSuccess: (response) => {
      syncPlanQueries(queryClient, tripId, response.data);
    },
  });
}

export function useInitializePackingList(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => tripsApi.initializePackingList(tripId),
    onSuccess: (response) => {
      syncPlanQueries(queryClient, tripId, response.data);
    },
  });
}

export function useExpiringDocuments(tripId: string, enabled = true) {
  return useQuery({
    queryKey: [...planKey(tripId), 'documents-expiring'],
    queryFn: async (): Promise<IDocumentDetail[]> => {
      const response = await tripsApi.getExpiringDocuments(tripId);
      const unwrapped = unwrapDirectPayload<IDocumentDetail[]>(response.data);
      return Array.isArray(unwrapped) ? unwrapped : [];
    },
    enabled: Boolean(tripId) && enabled,
    staleTime: 45_000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  });
}

export function useAddDocument(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      tripsApi.addDocument(tripId, data),
    onSuccess: (response) => {
      syncPlanQueries(queryClient, tripId, response.data, ['documents-expiring']);
    },
  });
}

export function useVerifyDocument(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (documentId: string) =>
      tripsApi.verifyDocument(tripId, documentId),
    onSuccess: (response) => {
      syncPlanQueries(queryClient, tripId, response.data, ['documents-expiring']);
    },
  });
}

export function useGetContacts(tripId: string) {
  return useQuery({
    queryKey: [...planKey(tripId), 'contacts'],
    queryFn: async (): Promise<IContact[]> => {
      const response = await tripsApi.getContacts(tripId);
      const unwrapped = unwrapDirectPayload<IContact[]>(response.data);
      return Array.isArray(unwrapped) ? unwrapped : [];
    },
    enabled: Boolean(tripId),
    staleTime: 45_000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  });
}

export function useAddContact(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<IContact>) => tripsApi.addContact(tripId, data),
    onSuccess: (response) => {
      syncPlanQueries(queryClient, tripId, response.data, ['contacts']);
    },
  });
}

export function useUpdateContact(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      contactId,
      data,
    }: {
      contactId: string;
      data: Partial<IContact>;
    }) => tripsApi.updateContact(tripId, contactId, data),
    onSuccess: (response) => {
      syncPlanQueries(queryClient, tripId, response.data, ['contacts']);
    },
  });
}

export function useDeleteContact(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (contactId: string) =>
      tripsApi.deleteContact(tripId, contactId),
    onSuccess: (response) => {
      syncPlanQueries(queryClient, tripId, response.data, ['contacts']);
    },
  });
}

export function useSetPrimaryContact(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ contactId, type }: { contactId: string; type: string }) =>
      tripsApi.setPrimaryContact(tripId, contactId, type),
    onSuccess: (response) => {
      syncPlanQueries(queryClient, tripId, response.data, ['contacts']);
    },
  });
}

export function useValidateActivation(tripId: string, enabled = true) {
  return useQuery({
    queryKey: [...planKey(tripId), 'validate-activation'],
    queryFn: async (): Promise<IActivationValidation | null> => {
      const response = await tripsApi.validateActivation(tripId);
      return unwrapDirectPayload<IActivationValidation>(response.data);
    },
    enabled: Boolean(tripId) && enabled,
    staleTime: 45_000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  });
}

export function useActivateTrip(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => tripsApi.activateTravelPlan(tripId),
    onSuccess: (response) => {
      syncPlanQueries(queryClient, tripId, response.data);
      void queryClient.invalidateQueries({
        queryKey: queryKeys.trips.detail(tripId),
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.trips.all });
    },
  });
}

export function useCompleteTrip(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => tripsApi.completeTrip(tripId),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.trips.detail(tripId),
      });
      void queryClient.invalidateQueries({ queryKey: planKey(tripId) });
      void queryClient.invalidateQueries({
        queryKey: [...planKey(tripId), 'summary'],
      });
      void queryClient.invalidateQueries({
        queryKey: [...planKey(tripId), 'progress'],
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.trips.all });
    },
  });
}

export function usePlanningProgress(tripId: string) {
  return useQuery({
    queryKey: [...planKey(tripId), 'progress'],
    queryFn: async (): Promise<IPlanningProgressResponse | null> => {
      const response = await tripsApi.getPlanningProgress(tripId);
      return unwrapDirectPayload<IPlanningProgressResponse>(response.data);
    },
    enabled: Boolean(tripId),
    staleTime: 45_000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  });
}

export function usePlanSummary(tripId: string) {
  return useQuery({
    queryKey: [...planKey(tripId), 'summary'],
    queryFn: async (): Promise<ITripSummaryResponse | null> => {
      const response = await tripsApi.getPlanSummary(tripId);
      return unwrapDirectPayload<ITripSummaryResponse>(response.data);
    },
    enabled: Boolean(tripId),
    staleTime: 45_000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  });
}

export function usePlanMutations(tripId: string) {
  const updatePlan = useUpdateTravelPlan(tripId);
  const updateSection = useUpdatePlanSection(tripId);
  const updateBudget = useUpdateBudget(tripId);
  const addChecklist = useAddChecklistItem(tripId);
  const toggleChecklist = useToggleChecklistItem(tripId);
  const updateChecklist = useUpdateChecklistItem(tripId);
  const deleteChecklist = useDeleteChecklistItem(tripId);
  const addItinerary = useAddItineraryDay(tripId);
  const updateItinerary = useUpdateItineraryDay(tripId);
  const deleteItinerary = useDeleteItineraryDay(tripId);
  const generateItinerary = useGenerateItinerary(tripId);
  const addFlight = useAddFlight(tripId);
  const updateFlight = useUpdateFlight(tripId);
  const deleteFlight = useDeleteFlight(tripId);
  const addAccommodation = useAddAccommodation(tripId);
  const updateAccommodation = useUpdateAccommodation(tripId);
  const deleteAccommodation = useDeleteAccommodation(tripId);
  const addTransport = useAddTransport(tripId);
  const updateTransport = useUpdateTransport(tripId);
  const deleteTransport = useDeleteTransport(tripId);
  const addPacking = useAddPackingItem(tripId);
  const togglePacking = useTogglePackingItem(tripId);
  const deletePacking = useDeletePackingItem(tripId);
  const initPacking = useInitializePackingList(tripId);
  const addDocument = useAddDocument(tripId);
  const verifyDocument = useVerifyDocument(tripId);
  const addContact = useAddContact(tripId);
  const updateContact = useUpdateContact(tripId);
  const deleteContact = useDeleteContact(tripId);
  const setPrimaryContact = useSetPrimaryContact(tripId);
  const activateTrip = useActivateTrip(tripId);
  const completeTrip = useCompleteTrip(tripId);

  return {
    updatePlan,
    updateSection,
    updateBudget,
    addChecklist,
    toggleChecklist,
    updateChecklist,
    deleteChecklist,
    addItinerary,
    updateItinerary,
    deleteItinerary,
    generateItinerary,
    addFlight,
    updateFlight,
    deleteFlight,
    addAccommodation,
    updateAccommodation,
    deleteAccommodation,
    addTransport,
    updateTransport,
    deleteTransport,
    addPacking,
    togglePacking,
    deletePacking,
    initPacking,
    addDocument,
    verifyDocument,
    addContact,
    updateContact,
    deleteContact,
    setPrimaryContact,
    activateTrip,
    completeTrip,
  };
}
