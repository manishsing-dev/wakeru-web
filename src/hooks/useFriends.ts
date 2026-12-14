import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { friendsApi } from '@/api/friends';
import { showToast } from '@/stores/toast.store';

export interface IFriendRequest {
  _id: string;
  fromUserId: string;
  fromName?: string;
  fromPhotoURL?: string;
  toUserId: string;
  toName?: string;
  toPhotoURL?: string;
  status: 'pending' | 'accepted' | 'declined' | string;
  message?: string;
  expiresAt?: string;
  createdAt: string;
  updatedAt?: string;
}

export function useFriends(search?: string) {
  return useQuery({
    queryKey: ['friends', 'list', search],
    queryFn: async () => {
      const response = await friendsApi.getFriends(search);
      return response.data?.friends || [];
    },
    staleTime: 30000,
  });
}

export function usePendingRequests() {
  return useQuery({
    queryKey: ['friends', 'requests'],
    queryFn: async (): Promise<IFriendRequest[]> => {
      const response = await friendsApi.getPendingRequests();
      return (response.data?.requests || []) as IFriendRequest[];
    },
    staleTime: 15000,
  });
}

export function useFriendSuggestions(options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: ['friends', 'suggestions'],
    queryFn: async () => {
      const response = await friendsApi.getSuggestions();
      return response.data?.suggestions || [];
    },
    enabled: options?.enabled,
    staleTime: 60000,
  });
}

export function useSendFriendRequest() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      toUserId,
      email,
      message,
    }: {
      toUserId?: string;
      email?: string;
      message?: string;
    }) => {
      const response = await friendsApi.sendRequest({ toUserId, email, message });
      return response.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['friends'] });
      showToast.success('Request Sent', 'Friend request sent successfully.');
    },
  });
}

export function useCancelFriendRequest() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (requestId: string) => {
      return friendsApi.cancelRequest(requestId);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['friends'] });
      showToast.success('Request Cancelled', 'Pending invitation withdrawn.');
    },
  });
}

export function useAcceptFriendRequest() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (requestId: string) => {
      return friendsApi.acceptRequest(requestId);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['friends'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      showToast.success('Friend Added! 🎉', 'You are now friends.');
    },
  });
}

export function useDeclineFriendRequest() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (requestId: string) => {
      return friendsApi.declineRequest(requestId);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['friends'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      showToast.info('Request Declined');
    },
  });
}

export function useRemoveFriend() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (friendUserId: string) => {
      return friendsApi.removeFriend(friendUserId);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['friends'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      showToast.info('Friend Removed');
    },
  });
}

export function useSearchFriendUsers(query: string) {
  return useQuery({
    queryKey: ['friends', 'search', query],
    queryFn: async () => {
      const response = await friendsApi.searchUsers(query);
      return response.data?.users || [];
    },
    enabled: query.length >= 2,
    staleTime: 10000,
  });
}

export function useCheckFriendship(friendUserId: string) {
  return useQuery({
    queryKey: ['friends', 'check', friendUserId],
    queryFn: async () => {
      const response = await friendsApi.checkFriendship(friendUserId);
      return response.data;
    },
    enabled: Boolean(friendUserId),
    staleTime: 30000,
  });
}

export function useBlockFriend() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (friendUserId: string) => {
      return friendsApi.blockFriend(friendUserId);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['friends'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      showToast.info('User Blocked');
    },
  });
}

export function useMuteFriend() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (
      input: string | { friendUserId: string; mute?: boolean },
    ) => {
      const friendUserId = typeof input === 'string' ? input : input.friendUserId;
      const mute = typeof input === 'string' ? true : (input.mute ?? true);
      const response = await friendsApi.muteFriend(friendUserId, mute);
      return { response, mute };
    },
    onSuccess: ({ mute }) => {
      void queryClient.invalidateQueries({ queryKey: ['friends'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      showToast.info(mute ? 'Friend Muted' : 'Friend Unmuted');
    },
  });
}

export function useSendTripInvite() {
  return useMutation({
    mutationFn: async (
      data:
        | {
            tripId: string;
            friendUids: string[];
            message?: string;
          }
        | {
            friendUserId: string;
            tripId: string;
            message?: string;
          },
    ) => {
      return friendsApi.sendTripInvite(data);
    },
    onSuccess: () => {
      showToast.success('Invite Sent! ✉️', 'Trip invitation has been sent.');
    },
  });
}

export function useRespondToTripInvite() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: {
      tripId: string;
      response: 'going' | 'interested' | 'maybe' | 'declined';
      inviterUid: string;
    }) => {
      return friendsApi.respondToTripInvite(data);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['friends', 'trip-invites'] });
      void queryClient.invalidateQueries({ queryKey: ['friends'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['trips'] });
      showToast.success('Response Sent');
    },
  });
}

export function useMyTripInvites() {
  return useQuery({
    queryKey: ['friends', 'trip-invites'],
    queryFn: async () => {
      const response = await friendsApi.getMyTripInvites();
      const raw = response.data as
        | { invites?: Array<Record<string, unknown>> }
        | Array<Record<string, unknown>>
        | undefined;
      if (Array.isArray(raw)) return raw;
      return raw?.invites || [];
    },
    staleTime: 15000,
  });
}

export function useFriendDetails(userId?: string) {
  return useQuery({
    queryKey: ['friends', 'details', userId],
    queryFn: async () => {
      if (!userId) return null;
      const response = await friendsApi.getFriendDetails(userId);
      const raw = response.data as { details?: Record<string, unknown> } | undefined;
      return raw?.details ?? response.data ?? null;
    },
    enabled: Boolean(userId),
    staleTime: 60000,
  });
}
