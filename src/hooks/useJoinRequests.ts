import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { joinRequestsApi, type JoinRequestItem } from '@/api/joinRequests';
import { useAuth } from '@/features/auth/AuthContext';
import { showToast } from '@/stores/toast.store';
import { queryKeys } from './queryKeys';

/** Clear the confirmed terminal request from both authorized views, then refetch
 * the affected trip/members and inbox. Keep other requests untouched. */
export async function refreshResolvedJoinRequest(queryClient: QueryClient, tripId: string, requestId: string) {
  const keys = [queryKeys.trips.adminJoinRequests(), queryKeys.trips.joinRequests(tripId)];
  for (const key of keys) {
    // Cancel any pre-decision GET before applying the confirmed server result.
    await queryClient.cancelQueries({ queryKey: key, exact: true });
    queryClient.setQueryData<JoinRequestItem[]>(key, rows=>rows?.filter(row=>row._id!==requestId));
    void queryClient.invalidateQueries({ queryKey: key, exact: true });
  }
  void queryClient.invalidateQueries({ queryKey: ['trips'] });
  void queryClient.invalidateQueries({ queryKey: ['notifications'] });
  void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
}
function pendingRows(rows: JoinRequestItem[]): JoinRequestItem[] {
  return rows.filter(row => row.status !== 'approved' && row.status !== 'rejected');
}

export function useAdminJoinRequests(enabled = true) {
  const { isAuthenticated, isInitialized } = useAuth();
  return useQuery({
    queryKey: queryKeys.trips.adminJoinRequests(),
    enabled: isInitialized && isAuthenticated && enabled,
    queryFn: async (): Promise<JoinRequestItem[]> => {
      const response = await joinRequestsApi.getAllAdminPending();
      if (response?.data?.requests) return pendingRows(response.data.requests);
      if (Array.isArray(response?.data)) {
        return pendingRows(response.data as JoinRequestItem[]);
      }
      if (Array.isArray(response)) return pendingRows(response);
      return [];
    },
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });
}

export function usePendingJoinRequests(tripId: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.trips.joinRequests(tripId),
    queryFn: async (): Promise<JoinRequestItem[]> => {
      const response = await joinRequestsApi.getPending(tripId);
      if (response?.data?.requests) return pendingRows(response.data.requests);
      if (Array.isArray(response?.data)) return pendingRows(response.data as JoinRequestItem[]);
      return [];
    },
    enabled: Boolean(tripId && enabled),
    retry: false,
    staleTime: 30_000,
    refetchOnWindowFocus: true,

  });
}

export function useApproveJoinRequest(tripId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (requestId: string) => {
      const response = await joinRequestsApi.approve(tripId, requestId);
      return response.data?.trip;
    },
    onSuccess: async (_trip, requestId) => {
      await refreshResolvedJoinRequest(queryClient, tripId, requestId);
      showToast.success('Request Approved!', 'Member has joined the trip.');
    },
    onError: (err) => {
      showToast.fromError(err, 'Could not approve join request');
      void queryClient.invalidateQueries({
        queryKey: queryKeys.trips.adminJoinRequests(),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.trips.joinRequests(tripId),
      });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
}

export function useRejectJoinRequest(tripId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (requestId: string) => {
      return joinRequestsApi.reject(tripId, requestId);
    },
    onSuccess: async (_response, requestId) => {
      await refreshResolvedJoinRequest(queryClient, tripId, requestId);
      showToast.info('Request Declined');
    },
    onError: (err) => {
      showToast.fromError(err, 'Could not decline join request');
      void queryClient.invalidateQueries({ queryKey: queryKeys.trips.adminJoinRequests() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.trips.joinRequests(tripId) });
    },
  });
}
