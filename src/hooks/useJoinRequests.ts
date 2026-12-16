import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { joinRequestsApi, type JoinRequestItem } from '@/api/joinRequests';
import { useAuth } from '@/features/auth/AuthContext';
import { showToast } from '@/stores/toast.store';

export function useAdminJoinRequests(enabled = true) {
  const { isAuthenticated, isInitialized } = useAuth();
  return useQuery({
    queryKey: ['admin-join-requests'],
    enabled: isInitialized && isAuthenticated && enabled,
    queryFn: async (): Promise<JoinRequestItem[]> => {
      const response = await joinRequestsApi.getAllAdminPending();
      if (response?.data?.requests) return response.data.requests;
      if (Array.isArray(response?.data)) {
        return response.data as JoinRequestItem[];
      }
      if (Array.isArray(response)) return response;
      return [];
    },
    staleTime: 15000,
  });
}

export function usePendingJoinRequests(tripId: string, enabled = true) {
  return useQuery({
    queryKey: ['trips', tripId, 'join-requests'],
    queryFn: async (): Promise<JoinRequestItem[]> => {
      try {
        const response = await joinRequestsApi.getPending(tripId);
        if (response?.data?.requests) return response.data.requests;
        if (Array.isArray(response?.data)) {
          return response.data as JoinRequestItem[];
        }
        return [];
      } catch {
        return [];
      }
    },
    enabled: Boolean(tripId && enabled),
    retry: false,
    staleTime: Infinity,
  });
}

export function useApproveJoinRequest(tripId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (requestId: string) => {
      const response = await joinRequestsApi.approve(tripId, requestId);
      return response.data?.trip;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin-join-requests'] });
      void queryClient.invalidateQueries({
        queryKey: ['trips', tripId, 'join-requests'],
      });
      void queryClient.invalidateQueries({ queryKey: ['trips', tripId] });
      void queryClient.invalidateQueries({ queryKey: ['trips'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      showToast.success('Request Approved! 🎉', 'Member has joined the trip.');
    },
    onError: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin-join-requests'] });
      void queryClient.invalidateQueries({
        queryKey: ['trips', tripId, 'join-requests'],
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
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin-join-requests'] });
      void queryClient.invalidateQueries({
        queryKey: ['trips', tripId, 'join-requests'],
      });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      showToast.info('Request Declined');
    },
  });
}
