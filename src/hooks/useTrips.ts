import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { tripsApi, type TripsQueryParams } from '@/api/trips';
import { useAuth } from '@/features/auth/AuthContext';
import { showToast } from '@/stores/toast.store';
import { parseSpendReconciliation, type SpendReconciliationState } from '@/lib/spendReconciliation';
import type { IStop, ITrip } from '@/types/trip.types';
import { queryKeys } from './queryKeys';

interface PaginatedTripsPayload {
  trips: ITrip[];
  pagination: {
    totalCount?: number;
    totalPages?: number;
    pages?: number;
    total?: number;
    page: number;
    limit: number;
    hasMore?: boolean;
  };
  stats?: {
    activeTripsCount?: number;
    totalSpentBase?: number;
    totalCountries?: number;
    totalTravelers?: number;
  };
}

export function useTripTemplates() {
  return useQuery({
    queryKey: queryKeys.trips.templates,
    queryFn: async () => {
      const response = await tripsApi.getTemplates();
      return response.data?.templates || [];
    },
    staleTime: Infinity,
  });
}

export function useMyTrips(filters?: {
  status?: string;
  includeArchived?: boolean;
  searchName?: string;
  searchUser?: string;
  dateRange?: string;
}) {
  const { isAuthenticated, isInitialized } = useAuth();

  return useInfiniteQuery({
    queryKey: queryKeys.trips.list(filters),
    enabled: isInitialized && isAuthenticated,
    queryFn: async ({ pageParam = 1 }): Promise<PaginatedTripsPayload> => {
      const params: TripsQueryParams = {
        ...filters,
        page: pageParam,
        limit: 10,
        includeStats: pageParam === 1 ? 'true' : 'false',
      };
      const response = await tripsApi.getMyTrips(params);
      return (
        response.data || {
          trips: [],
          pagination: { page: pageParam, limit: 10, totalPages: 1, totalCount: 0 },
        }
      );
    },
    getNextPageParam: (lastPage) => {
      const pagination = lastPage?.pagination;
      if (!pagination) return undefined;
      const currentPage = Number(pagination.page ?? 1);
      const totalPages = Number(pagination.totalPages ?? pagination.pages ?? 1);
      if (pagination.hasMore === true || currentPage < totalPages) {
        return currentPage + 1;
      }
      return undefined;
    },
    initialPageParam: 1,
    retry: 1,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  });
}

export function useLatestTrip() {
  const { isAuthenticated, isInitialized } = useAuth();

  return useQuery({
    queryKey: queryKeys.trips.latest,
    enabled: isInitialized && isAuthenticated,
    queryFn: async () => {
      const response = await tripsApi.getMyTrips({
        limit: 1,
        includeStats: 'false',
      });
      return response.data?.trips?.[0] || null;
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
}

export function useTrip(tripId: string) {
  const { isAuthenticated, isInitialized } = useAuth();

  return useQuery({
    queryKey: queryKeys.trips.detail(tripId),
    queryFn: async () => {
      const response = await tripsApi.getTrip(tripId);
      return response.data?.trip ?? null;
    },
    enabled: isInitialized && isAuthenticated && Boolean(tripId),
    staleTime: 45_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: true,
    placeholderData: keepPreviousData,
  });
}

export function useTripSummary(tripId: string) {
  const { isAuthenticated, isInitialized } = useAuth();
  return useQuery({
    queryKey: queryKeys.trips.summary(tripId),
    queryFn: async () => {
      const response = await tripsApi.getTripSummary(tripId);
      return response.data?.summary ?? null;
    },
    enabled: isAuthenticated && isInitialized && Boolean(tripId),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
}

export function useTripSpendReconciliation(tripId: string, enabled = true) {
  const { isAuthenticated, isInitialized } = useAuth();
  const active = isAuthenticated && isInitialized && Boolean(tripId) && enabled;
  const query = useQuery({
    queryKey: queryKeys.trips.spendReconciliation(tripId),
    enabled: active,
    retry: false,
    staleTime: 15_000,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const response = await tripsApi.getSpendReconciliation(tripId);
      return parseSpendReconciliation(response.data?.reconciliation);
    },
  });
  const state: SpendReconciliationState = !active || query.isError
    ? {status:'unavailable'}
    : query.isLoading || query.isFetching
      ? {status:'loading'}
      : query.data ? {status:'ready',reconciliation:query.data} : {status:'unavailable'};
  return { ...query, state };
}

export function useTripStory(tripId: string) {
  const { isAuthenticated, isInitialized } = useAuth();
  return useQuery({
    queryKey: queryKeys.trips.story(tripId),
    queryFn: async () => {
      const response = await tripsApi.getTripStory(tripId);
      return response.data?.story ?? null;
    },
    enabled: isAuthenticated && isInitialized && Boolean(tripId),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
}

export function useTripMembers(
  tripId: string,
  options?: { enabled?: boolean; refetchInterval?: number | false },
) {
  return useQuery({
    queryKey: queryKeys.trips.members(tripId),
    queryFn: async () => {
      const response = await tripsApi.getMembers(tripId);
      return response.data;
    },
    enabled: Boolean(tripId) && (options?.enabled ?? true),
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    refetchInterval: options?.refetchInterval ?? false,
    refetchIntervalInBackground: false,

  });
}

export function useCreateTrip() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      template,
      data,
    }: {
      template?: string;
      data: Partial<ITrip> & Record<string, unknown>;
    }) => {
      const response = template
        ? await tripsApi.createFromTemplate(template, data)
        : await tripsApi.create(data);
      const serverTrip = response.data?.trip;
      if (!serverTrip) {
        throw new Error(response.message || 'Failed to create trip');
      }
      queryClient.setQueryData(
        queryKeys.trips.detail(serverTrip._id),
        serverTrip,
      );
      return serverTrip;
    },
    onSuccess: (trip) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.trips.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.trips.latest });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      if (trip?._id) {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.trips.detail(trip._id),
        });
      }
      showToast.success('Trip Created! ✈️', 'Ready to add stops and split expenses.');
    },
  });
}

export function useUpdateTrip() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      tripId,
      data,
    }: {
      tripId: string;
      data: Partial<ITrip> & Record<string, unknown>;
    }) => {
      const response = await tripsApi.updateTrip(tripId, data);
      return response.data?.trip;
    },
    onSuccess: (_res, { tripId }) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.trips.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.trips.latest });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.trips.detail(tripId),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.trips.summary(tripId),
      });
      void queryClient.invalidateQueries({ queryKey: ['invitations'] });
      showToast.success('Trip Updated', 'Trip details saved successfully.');
    },
  });
}

export function useArchiveTrip() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (tripId: string) => tripsApi.archiveTrip(tripId),
    onSuccess: (_res, tripId) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.trips.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.trips.latest });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.trips.detail(tripId),
      });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      showToast.info('Trip Archived', 'Moved to archived trips.');
    },
  });
}

export function useUnarchiveTrip() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (tripId: string) => tripsApi.unarchiveTrip(tripId),
    onSuccess: (_res, tripId) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.trips.all });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.trips.detail(tripId),
      });
      showToast.success('Trip Restored', 'Trip moved back to active.');
    },
  });
}

export function useDeleteTripPermanent() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (tripId: string) => tripsApi.deleteTripPermanent(tripId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.trips.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.trips.latest });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      showToast.info('Trip Deleted', 'Trip permanently deleted.');
    },
    onError: (err, tripId) => {
      showToast.fromError(err, 'Could not delete trip');
      void queryClient.invalidateQueries({ queryKey: queryKeys.trips.detail(tripId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.trips.all });
    },
  });
}

export function useJoinTrip() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (inviteCode: string) => {
      const response = await tripsApi.joinTrip(inviteCode);
      return response.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.trips.all });
      void queryClient.invalidateQueries({ queryKey: ['invitations'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      showToast.success(
        'Request Sent! ✉️',
        'Your request has been sent to the trip admin.',
      );
    },
  });
}

export function useAddStop() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      tripId,
      data,
    }: {
      tripId: string;
      data: Partial<IStop> & Record<string, unknown>;
    }) => {
      const response = await tripsApi.addStop(tripId, data);
      return response.data;
    },
    onSuccess: (_res, { tripId }) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.trips.detail(tripId),
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.trips.list() });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.trips.summary(tripId),
      });
      showToast.success('Stop Added! 📍', 'New destination added to the trip.');
    },
  });
}

export function useUpdateStop() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      tripId,
      stopId,
      data,
    }: {
      tripId: string;
      stopId: string;
      data: Partial<IStop> & Record<string, unknown>;
    }) => {
      const response = await tripsApi.updateStop(tripId, stopId, data);
      return response.data?.stop;
    },
    onSuccess: (_res, { tripId }) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.trips.detail(tripId),
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.trips.list() });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.trips.summary(tripId),
      });
      showToast.success('Stop Updated', 'Destination details updated.');
    },
  });
}

export function useUpdateStopRate() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      tripId,
      stopId,
      data,
    }: {
      tripId: string;
      stopId: string;
      data: Record<string, unknown>;
    }) => {
      const response = await tripsApi.updateStopRate(tripId, stopId, data);
      return response.data?.stop;
    },
    onSuccess: (_res, { tripId }) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.trips.detail(tripId),
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.trips.list() });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.expenses.byTrip(tripId),
      });
      showToast.success('Rate Updated', 'Exchange rate saved.');
    },
  });
}

export function useReorderStops() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      tripId,
      stopIds,
    }: {
      tripId: string;
      stopIds: string[];
    }) => {
      const response = await tripsApi.reorderStops(tripId, stopIds);
      return response.data?.stops;
    },
    onSuccess: (_res, { tripId }) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.trips.detail(tripId),
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.trips.list() });
      showToast.info('Itinerary Updated', 'Stops reordered.');
    },
  });
}

export function useDeleteStop() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      tripId,
      stopId,
    }: {
      tripId: string;
      stopId: string;
    }) => tripsApi.deleteStop(tripId, stopId),
    onSuccess: (_res, { tripId }) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.trips.detail(tripId),
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.trips.list() });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.trips.summary(tripId),
      });
      showToast.info('Stop Removed', 'Destination removed from trip.');
    },
  });
}

export function useUpdateMemberRole() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      tripId,
      userId,
      role,
    }: {
      tripId: string;
      userId: string;
      role: string;
    }) => tripsApi.updateMemberRole(tripId, userId, role),
    onSuccess: (_res, { tripId }) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.trips.members(tripId),
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.trips.list() });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.trips.detail(tripId),
      });
      showToast.success('Role Updated', 'Member role updated successfully.');
    },
  });
}

export function useTransferOwnership() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      tripId,
      newOwnerUserId,
    }: {
      tripId: string;
      newOwnerUserId: string;
    }) => {
      const response = await tripsApi.transferOwnership(tripId, newOwnerUserId);
      return response.data?.trip;
    },
    onSuccess: (_res, { tripId }) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.trips.members(tripId),
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.trips.list() });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.trips.detail(tripId),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.trips.summary(tripId),
      });
      showToast.success(
        'Ownership Transferred',
        'Trip ownership has been transferred and you are now an admin.',
      );
    },
    onError: (err) => {
      showToast.fromError(err, 'Failed to Transfer Ownership');
    },
  });
}

export function useAddTripMember() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      tripId,
      userId,
      role = 'member',
    }: {
      tripId: string;
      userId: string;
      role?: string;
    }) => tripsApi.addMember(tripId, userId, role),
    onSuccess: (_res, { tripId }) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.trips.members(tripId),
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.trips.list() });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.trips.detail(tripId),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.trips.summary(tripId),
      });
      void queryClient.invalidateQueries({ queryKey: ['invitations'] });
      showToast.success('Invitation Sent ✉️', 'Invitation sent to join this trip.');
    },
  });
}

export function useRemoveMember() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      tripId,
      userId,
    }: {
      tripId: string;
      userId: string;
    }) => tripsApi.removeMember(tripId, userId),
    onSuccess: (_res, { tripId }) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.trips.members(tripId),
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.trips.list() });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.trips.detail(tripId),
      });
      showToast.info('Member Removed', 'User removed from trip.');
    },
  });
}

export function useGenerateInvite() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      tripId,
      expiresInDays,
    }: {
      tripId: string;
      expiresInDays?: number;
    }) => {
      const response = await tripsApi.generateInvite(tripId, expiresInDays);
      return response.data;
    },
    onSuccess: (_res, { tripId }) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.trips.detail(tripId),
      });
      showToast.success(
        'Invite Code Generated 🔗',
        'Share the code with your companions.',
      );
    },
  });
}

export function useRevokeInvite() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (tripId: string) => tripsApi.revokeInvite(tripId),
    onSuccess: (_res, tripId) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.trips.detail(tripId),
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.trips.all });
      showToast.info(
        'Invite Revoked',
        'Previous invite code has been deactivated.',
      );
    },
    onError: (err) => {
      showToast.fromError(err, 'Failed to Revoke Invite');
    },
  });
}
