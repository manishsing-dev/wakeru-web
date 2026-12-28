import apiClient, { ApiResponse } from './client';

export interface TripInvitationItem {
  _id: string;
  id?: string;
  tripId: string | { _id: string; title?: string; name?: string; destination?: string };
  tripTitle?: string;
  fromUser?: { _id?: string; displayName?: string; name?: string; photoURL?: string };
  toUser?: { _id?: string; displayName?: string; email?: string; photoURL?: string };
  toUserId?: string;
  toName?: string;
  toEmail?: string;
  email?: string;
  message?: string;
  status: 'pending' | 'accepted' | 'declined' | 'cancelled' | 'expired';
  createdAt?: string;
  updatedAt?: string;
  expiresAt?: string;
}

export const invitationsApi = {
  getPending: async (): Promise<
    ApiResponse<{ invitations: TripInvitationItem[] }>
  > => {
    return apiClient.get('/invitations/pending');
  },

  send: async (
    tripIdOrPayload:
      | string
      | { tripId: string; toUserId?: string; email?: string; message?: string },
    toUserId?: string,
    message?: string,
    email?: string,
  ): Promise<ApiResponse<{ invitation: TripInvitationItem }>> => {
    if (typeof tripIdOrPayload === 'object') {
      return apiClient.post('/invitations/send', tripIdOrPayload);
    }
    return apiClient.post('/invitations/send', {
      tripId: tripIdOrPayload,
      toUserId,
      message,
      email,
    });
  },

  accept: async (invitationId: string, expectedUpdatedAt?: string): Promise<ApiResponse<{tripId?:string;trip?:{_id?:string;id?:string}}>> => {
    return apiClient.post(`/invitations/${invitationId}/accept`, {expectedUpdatedAt});
  },

  decline: async (invitationId: string, expectedUpdatedAt?: string): Promise<ApiResponse<void>> => {
    return apiClient.post(`/invitations/${invitationId}/decline`, {expectedUpdatedAt});
  },

  getSent: async (): Promise<
    ApiResponse<{ invitations: TripInvitationItem[] }>
  > => {
    return apiClient.get('/invitations/sent');
  },

  getById: async (
    invitationId: string,
  ): Promise<ApiResponse<{ invitation: TripInvitationItem }>> => {
    return apiClient.get(`/invitations/${invitationId}`);
  },

  cancel: async (invitationId: string, expectedUpdatedAt?: string): Promise<ApiResponse<void>> => {
    return apiClient.post(`/invitations/${invitationId}/cancel`, {expectedUpdatedAt});
  },
};
