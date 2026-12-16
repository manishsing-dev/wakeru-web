import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { invitationsApi, type TripInvitationItem } from '@/api/invitations';
import { useAuth } from '@/features/auth/AuthContext';
import { showToast } from '@/stores/toast.store';

export function usePendingInvitations(enabled = true) {
  const { isAuthenticated, isInitialized } = useAuth();
  return useQuery({
    queryKey: ['invitations', 'pending'],
    enabled: isInitialized && isAuthenticated && enabled,
    queryFn: async (): Promise<TripInvitationItem[]> => {
      const response = await invitationsApi.getPending();
      if (Array.isArray(response)) return response;
      if (response?.data?.invitations) return response.data.invitations;
      if (Array.isArray(response?.data)) {
        return response.data as TripInvitationItem[];
      }
      return [];
    },
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
}

export function useSentInvitations() {
  return useQuery({
    queryKey: ['invitations', 'sent'],
    queryFn: async (): Promise<TripInvitationItem[]> => {
      const response = await invitationsApi.getSent();
      return response.data?.invitations || [];
    },
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
}

export function useInvitation(invitationId: string) {
  return useQuery({
    queryKey: ['invitations', 'detail', invitationId],
    queryFn: async (): Promise<TripInvitationItem | null> => {
      const response = await invitationsApi.getById(invitationId);
      return response.data?.invitation ?? null;
    },
    enabled: Boolean(invitationId),
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
}

export function useSendInvitation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      tripId,
      toUserId,
      email,
      message,
    }: {
      tripId: string;
      toUserId?: string;
      email?: string;
      message?: string;
    }) => {
      const response = await invitationsApi.send({
        tripId,
        toUserId,
        email,
        message,
      });
      return response.data?.invitation;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['invitations'] });
    },
  });
}

export function useAcceptInvitation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (invitationId: string) => {
      return invitationsApi.accept(invitationId);
    },
    onSuccess: () => {
      showToast.success('Invitation Accepted! 🎉', 'You have joined the trip.');
      void queryClient.invalidateQueries({ queryKey: ['invitations'] });
      void queryClient.invalidateQueries({ queryKey: ['trips'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['ledger'] });
      void queryClient.invalidateQueries({ queryKey: ['settlements'] });
    },
    onError: (error) => {
      showToast.fromError(error, 'Failed to Accept Invitation');
      void queryClient.invalidateQueries({ queryKey: ['invitations'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
}

export function useDeclineInvitation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (invitationId: string) => {
      return invitationsApi.decline(invitationId);
    },
    onSuccess: () => {
      showToast.info('Invitation Declined');
      void queryClient.invalidateQueries({ queryKey: ['invitations'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (error) => {
      showToast.fromError(error, 'Failed to Decline Invitation');
      void queryClient.invalidateQueries({ queryKey: ['invitations'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
}

export function useCancelInvitation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (invitationId: string) => {
      return invitationsApi.cancel(invitationId);
    },
    onSuccess: () => {
      showToast.info('Invitation Cancelled');
      void queryClient.invalidateQueries({ queryKey: ['invitations'] });
    },
  });
}
