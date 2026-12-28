import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { tripsApi } from '@/api/trips';
import { useAuth } from '@/features/auth/AuthContext';
import { getActiveQueryScope, getActiveQueryScopeRevision } from '@/lib/queryScope';
import { filterPackingPlan, successfulPackingResponse, scopedPackingMutationReceipt } from '@/lib/plannerPackingScope';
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
import { parseBudgetSpendingPace } from '@/lib/budgetSpendingPace';
import { confirmedItineraryRevision } from '@/lib/itineraryRevisionReceipt';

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
  extraSubKeys: readonly string[] = [],
) {
  // A mutation response can arrive after an account/region change and can
  // contain every private plan section. Refetch the authorized query instead
  // of seeding that response into whichever account is active at completion.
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

function usePackingReadScope() {
  const { user } = useAuth();
  const account = getActiveQueryScope();
  const revision = getActiveQueryScopeRevision();
  const aliases = new Set([user?._id, user?.id, user?.firebaseUid].filter((id): id is string => typeof id === 'string' && !!id && id.trim() === id));
  if (!aliases.has(account.userId)) aliases.clear();
  const assertCurrent = () => {
    const current = getActiveQueryScope();
    if (!aliases.size || current.userId !== account.userId || current.region !== account.region || getActiveQueryScopeRevision() !== revision) {
      throw new Error('Planner account scope changed.');
    }
  };
  const verify = (payload: ITravelPlan | null, tripId: string, success: boolean): ITravelPlan => {
    assertCurrent();
    if (!success || !payload || payload.tripId !== tripId) throw new Error('Planner trip unavailable.');
    return filterPackingPlan(payload, aliases);
  };
  const mutation = async (tripId: string, send: () => Promise<unknown>) => {
    assertCurrent();
    const raw = await send();
    assertCurrent();
    const receipt = scopedPackingMutationReceipt(raw, tripId, aliases);
    if (!receipt) throw new Error('Packing change could not be confirmed; refresh before retrying.');
    return receipt;
  };
  return { revision, ready: aliases.size > 0, verify, mutation };
}

export function useTravelPlan(
  tripId: string,
  options?: { enabled?: boolean; sections?: string },
) {
  const sections = options?.sections;
  const scope = usePackingReadScope();
  return useQuery({
    queryKey: [...planKey(tripId), sections ?? 'all', scope.ready ? scope.revision : 'unready'],
    queryFn: async (): Promise<ITravelPlan> => {
      const response = await tripsApi.getTravelPlan(
        tripId,
        sections ? { sections } : undefined,
      );
      const unwrapped = unwrapTravelPlanPayload(response.data);
      return scope.verify(unwrapped, tripId, successfulPackingResponse(response));
    },
    enabled: Boolean(tripId) && scope.ready && (options?.enabled ?? true),
    staleTime: 45_000,
    refetchOnWindowFocus: false,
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
  const scope = usePackingReadScope();
  return useQuery({
    queryKey: [...planKey(tripId), 'section', section, scope.ready ? scope.revision : 'unready'],
    queryFn: async (): Promise<ITravelPlan> => {
      const response = await tripsApi.getTravelPlanSection(tripId, section);
      const unwrapped = unwrapTravelPlanPayload(response.data);
      return scope.verify(unwrapped, tripId, successfulPackingResponse(response));
    },
    enabled: Boolean(tripId && section) && scope.ready && (options?.enabled ?? true),
    staleTime: 45_000,
    refetchOnWindowFocus: false,
  });
}

export function useUpdateTravelPlan(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<ITravelPlan> & Record<string, unknown>) =>
      tripsApi.updateTravelPlan(tripId, data),
    onSuccess: () => {
      syncPlanQueries(queryClient, tripId, ['budget']);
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
    onSuccess: () => {
      syncPlanQueries(queryClient, tripId, ['budget']);
    },
  });
}

export function useBudgetAnalysis(tripId: string) {
  return useQuery({
    queryKey: [...planKey(tripId), 'budget'],
    queryFn: async (): Promise<IBudgetAnalysis | null> => {
      const response = await tripsApi.getBudgetAnalysis(tripId);
      const payload = unwrapDirectPayload<IBudgetAnalysis>(response.data);
      if (!payload) return null;
      const spendingPace = parseBudgetSpendingPace(payload.spendingPace, {
        tripId, currency: payload.overview?.currency ?? '', utcDay: new Date().toISOString().slice(0, 10),
      });
      return { ...payload, spendingPace };
    },
    enabled: Boolean(tripId),
    staleTime: 45_000,
    refetchOnWindowFocus: true,
  });
}

export function useUpdateBudget(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      tripsApi.updateBudget(tripId, data),
    onSuccess: () => {
      syncPlanQueries(queryClient, tripId, ['budget']);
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
  });
}

export function useAddChecklistItem(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      tripsApi.addChecklistItem(tripId, data),
    onSuccess: () => {
      syncPlanQueries(queryClient, tripId, ['checklist-urgent']);
    },
  });
}

export function useToggleChecklistItem(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (itemId: string) =>
      tripsApi.toggleChecklistItem(tripId, itemId),
    onSuccess: () => {
      syncPlanQueries(queryClient, tripId, ['checklist-urgent']);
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
    onSuccess: () => {
      syncPlanQueries(queryClient, tripId, ['checklist-urgent']);
    },
  });
}

export function useDeleteChecklistItem(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (itemId: string) =>
      tripsApi.deleteChecklistItem(tripId, itemId),
    onSuccess: () => {
      syncPlanQueries(queryClient, tripId, ['checklist-urgent']);
    },
  });
}

function requireItineraryReceipt<T>(response: T, tripId: string, expectedVersion: number, allowNoChange = false): T {
  if (!confirmedItineraryRevision(response, tripId, expectedVersion, allowNoChange)) {
    throw new Error('The server did not confirm the reviewed revision. Refresh the itinerary before trying again.');
  }
  return response;
}

export function useAddItineraryDay(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: Record<string, unknown> & { expectedVersion: number }) =>
      requireItineraryReceipt(await tripsApi.addItineraryDay(tripId, data), tripId, data.expectedVersion),
    onSettled: () => syncPlanQueries(queryClient, tripId),
  });
}

export function useUpdateItineraryDay(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ dayId, data }: {
      dayId: string;
      data: Record<string, unknown> & { expectedVersion: number };
    }) => requireItineraryReceipt(await tripsApi.updateItineraryDay(tripId, dayId, data), tripId, data.expectedVersion),
    onSettled: () => syncPlanQueries(queryClient, tripId),
  });
}

export function useMoveItineraryActivity(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({dayId, activityId, targetDayId, expectedVersion, idempotencyKey}: {
      dayId: string; activityId: string; targetDayId: string; expectedVersion: number; idempotencyKey: string;
    }) => {
      const response = await tripsApi.moveItineraryActivity(tripId, dayId, activityId, targetDayId, expectedVersion, idempotencyKey);
      if (response.data?.saved !== true || response.data.version !== expectedVersion + 1) {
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
    mutationFn: async ({ dayId, expectedVersion }: { dayId: string; expectedVersion: number }) =>
      requireItineraryReceipt(await tripsApi.deleteItineraryDay(tripId, dayId, expectedVersion), tripId, expectedVersion),
    onSettled: () => syncPlanQueries(queryClient, tripId),
  });
}

export function useGenerateItinerary(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (expectedVersion: number) =>
      requireItineraryReceipt(await tripsApi.generateItinerary(tripId, expectedVersion), tripId, expectedVersion, true),
    onSettled: () => syncPlanQueries(queryClient, tripId),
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
  });
}

export function useAddFlight(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      tripsApi.addFlight(tripId, data),
    onSuccess: () => {
      syncPlanQueries(queryClient, tripId, ['flights-upcoming', 'budget']);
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
    onSuccess: () => {
      syncPlanQueries(queryClient, tripId, ['flights-upcoming', 'budget']);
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
    onSuccess: () => {
      syncPlanQueries(queryClient, tripId, ['flights-upcoming', 'budget']);
    },
  });
}

export function useAddAccommodation(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      tripsApi.addAccommodation(tripId, data),
    onSuccess: () => {
      syncPlanQueries(queryClient, tripId, ['budget']);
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
    onSuccess: () => {
      syncPlanQueries(queryClient, tripId, ['budget']);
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
    onSuccess: () => {
      syncPlanQueries(queryClient, tripId, ['budget']);
    },
  });
}

export function useAddTransport(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      tripsApi.addTransport(tripId, data),
    onSuccess: () => {
      syncPlanQueries(queryClient, tripId, ['budget']);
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
    onSuccess: () => {
      syncPlanQueries(queryClient, tripId, ['budget']);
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
    onSuccess: () => {
      syncPlanQueries(queryClient, tripId, ['budget']);
    },
  });
}

export function useAddPackingItem(tripId: string) {
  const queryClient = useQueryClient();
  const scope = usePackingReadScope();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      scope.mutation(tripId, () => tripsApi.addPackingItem(tripId, data)),
    onSuccess: () => {
      syncPlanQueries(queryClient, tripId);
    },
  });
}

export function useAssignPackingItem(tripId: string) {
  const queryClient = useQueryClient();
  const scope = usePackingReadScope();
  return useMutation({
    mutationFn: (data: { categoryId: string; itemId: string; assignedTo: string | null; expectedAssignedTo: string | null }) =>
      scope.mutation(tripId, () => tripsApi.assignPackingItem(tripId, data.categoryId, data.itemId, { assignedTo: data.assignedTo, expectedAssignedTo: data.expectedAssignedTo })),
    onSuccess: () => syncPlanQueries(queryClient, tripId),
  });
}

export function useTogglePackingItem(tripId: string) {
  const queryClient = useQueryClient();
  const scope = usePackingReadScope();
  return useMutation({
    mutationFn: ({
      categoryId,
      itemId,
    }: {
      categoryId: string;
      itemId: string;
    }) => scope.mutation(tripId, () => tripsApi.togglePackingItem(tripId, categoryId, itemId)),
    onSuccess: () => {
      syncPlanQueries(queryClient, tripId);
    },
  });
}

export function useDeletePackingItem(tripId: string) {
  const queryClient = useQueryClient();
  const scope = usePackingReadScope();
  return useMutation({
    mutationFn: ({
      categoryId,
      itemId,
    }: {
      categoryId: string;
      itemId: string;
    }) => scope.mutation(tripId, () => tripsApi.deletePackingItem(tripId, categoryId, itemId)),
    onSuccess: () => {
      syncPlanQueries(queryClient, tripId);
    },
  });
}

export function useInitializePackingList(tripId: string) {
  const queryClient = useQueryClient();
  const scope = usePackingReadScope();
  return useMutation({
    mutationFn: () => scope.mutation(tripId, () => tripsApi.initializePackingList(tripId)),
    onSuccess: () => {
      syncPlanQueries(queryClient, tripId);
    },
  });
}

export function useExpiringDocuments(tripId: string, enabled = true) {
  return useQuery({
    queryKey: [...planKey(tripId), 'documents-expiring'],
    queryFn: async (): Promise<IDocumentDetail[]> => {
      const response = await tripsApi.getExpiringDocuments(tripId);
      const unwrapped = unwrapDirectPayload<IDocumentDetail[]>(response.data);
      if (!Array.isArray(unwrapped)) throw new Error('Current trip information unavailable.');
      return unwrapped;
    },
    enabled: Boolean(tripId) && enabled,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  });
}

export function useAddDocument(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      tripsApi.addDocument(tripId, data),
    onSuccess: () => {
      syncPlanQueries(queryClient, tripId, ['documents-expiring']);
    },
  });
}

export function useVerifyDocument(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (documentId: string) =>
      tripsApi.verifyDocument(tripId, documentId),
    onSuccess: () => {
      syncPlanQueries(queryClient, tripId, ['documents-expiring']);
    },
  });
}

export function useGetContacts(tripId: string) {
  return useQuery({
    queryKey: [...planKey(tripId), 'contacts'],
    queryFn: async (): Promise<IContact[]> => {
      const response = await tripsApi.getContacts(tripId);
      const unwrapped = unwrapDirectPayload<IContact[]>(response.data);
      if (!Array.isArray(unwrapped)) throw new Error('Current trip information unavailable.');
      return unwrapped;
    },
    enabled: Boolean(tripId),
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  });
}

export function useAddContact(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<IContact>) => tripsApi.addContact(tripId, data),
    onSuccess: () => {
      syncPlanQueries(queryClient, tripId, ['contacts']);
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
    onSuccess: () => {
      syncPlanQueries(queryClient, tripId, ['contacts']);
    },
  });
}

export function useDeleteContact(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (contactId: string) =>
      tripsApi.deleteContact(tripId, contactId),
    onSuccess: () => {
      syncPlanQueries(queryClient, tripId, ['contacts']);
    },
  });
}

export function useSetPrimaryContact(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ contactId, type }: { contactId: string; type: string }) =>
      tripsApi.setPrimaryContact(tripId, contactId, type),
    onSuccess: () => {
      syncPlanQueries(queryClient, tripId, ['contacts']);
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
  });
}

export function useActivateTrip(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => tripsApi.activateTravelPlan(tripId),
    onSuccess: () => {
      syncPlanQueries(queryClient, tripId);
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
