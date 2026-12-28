import apiClient, { ApiResponse } from './client';
import { ITrip } from '@/types/trip.types';

export interface JoinRequestItem {
  _id: string;
  id?: string;
  tripId: string;
  userId?: string;
  userName?: string | null;
  user?: {
    _id: string;
    displayName?: string;
    name?: string;
    email?: string;
    photoURL?: string;
  };
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  updatedAt?: string;
}

export const joinRequestsApi = {
  getPending: async (
    tripId: string,
  ): Promise<ApiResponse<{ requests: JoinRequestItem[] }>> => {
    return apiClient.get(`/trips/${tripId}/join-requests`);
  },

  getAllAdminPending: async (): Promise<
    ApiResponse<{ requests: JoinRequestItem[] }>
  > => {
    return apiClient.get('/trips/join-requests/all');
  },

  approve: async (
    tripId: string,
    requestId: string,
    expectedUpdatedAt?: string,
  ): Promise<ApiResponse<{ trip: ITrip }>> => {
    return apiClient.post(
      `/trips/${tripId}/join-requests/${requestId}/approve`, {expectedUpdatedAt},
    );
  },

  reject: async (
    tripId: string,
    requestId: string,
    expectedUpdatedAt?: string,
  ): Promise<ApiResponse<void>> => {
    return apiClient.post(`/trips/${tripId}/join-requests/${requestId}/reject`, {expectedUpdatedAt});
  },
};
