import apiClient, { ApiResponse } from './client';
import {
  FriendTripInvitePayloadSchema,
  FriendTripInviteRespondPayloadSchema,
  validateContract,
} from './schemas';
import { IUser } from '@/types/user.types';
import type { FriendBalance } from '@/lib/friendBalances';

export interface FriendItem extends FriendBalance {
  _id: string;
  id?: string;
  userId?: string;
  user?: IUser;
  friend?: IUser;
  displayName?: string;
  name?: string;
  email?: string;
  photoURL?: string;
  photoUrl?: string;
  avatar?: string;
  netBalance?: number;
  createdAt?: string;
}

export interface FriendRequestItem {
  _id: string;
  id?: string;
  fromUser?: IUser;
  toUser?: IUser;
  fromUserId?: string;
  toUserId?: string;
  message?: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: string;
}

export interface SendFriendRequestPayload {
  toUserId?: string;
  email?: string;
  message?: string;
}

export const friendsApi = {
  sendRequest: (
    toUserIdOrPayload: string | SendFriendRequestPayload,
    message?: string,
  ): Promise<ApiResponse<{ request: FriendRequestItem }>> => {
    const payload: SendFriendRequestPayload =
      typeof toUserIdOrPayload === 'string'
        ? { toUserId: toUserIdOrPayload, message }
        : toUserIdOrPayload;

    if (
      (!payload.toUserId || payload.toUserId === 'undefined') &&
      !payload.email?.trim()
    ) {
      throw new Error('toUserId or email is required');
    }
    return apiClient.post('/friends/request', payload);
  },

  cancelRequest: (requestId: string): Promise<ApiResponse<void>> => {
    if (!requestId || requestId === 'undefined') {
      throw new Error('requestId is required');
    }
    return apiClient.delete(`/friends/request/${requestId}`);
  },

  acceptRequest: (requestId: string): Promise<ApiResponse<Record<string, unknown>>> => {
    if (!requestId || requestId === 'undefined') {
      throw new Error('requestId is required');
    }
    return apiClient.post(`/friends/request/${requestId}/accept`);
  },

  declineRequest: (requestId: string): Promise<ApiResponse<Record<string, unknown>>> => {
    if (!requestId || requestId === 'undefined') {
      throw new Error('requestId is required');
    }
    return apiClient.post(`/friends/request/${requestId}/decline`);
  },

  removeFriend: (friendUserId: string): Promise<ApiResponse<void>> => {
    if (!friendUserId || friendUserId === 'undefined') {
      throw new Error('friendUserId is required');
    }
    return apiClient.delete(`/friends/${friendUserId}`);
  },

  getFriends: (
    search?: string,
  ): Promise<ApiResponse<{ friends: FriendItem[] }>> =>
    apiClient.get('/friends', { params: { search } }),

  getPendingRequests: (): Promise<
    ApiResponse<{ requests: FriendRequestItem[]; sentRequests?: FriendRequestItem[] }>
  > => apiClient.get('/friends/requests'),

  searchUsers: (
    query: string,
  ): Promise<ApiResponse<{ users: IUser[] }>> =>
    apiClient.get('/friends/search', { params: { query } }),

  getSuggestions: (): Promise<ApiResponse<{ suggestions: IUser[] }>> =>
    apiClient.get('/friends/suggestions'),

  checkFriendship: (
    friendUserId: string,
  ): Promise<ApiResponse<{ areFriends?: boolean; isFriend?: boolean; status?: string }>> => {
    if (!friendUserId || friendUserId === 'undefined') {
      throw new Error('friendUserId is required');
    }
    return apiClient.get(`/friends/check/${friendUserId}`);
  },

  getFriendDetails: (
    friendUserId: string,
  ): Promise<ApiResponse<Record<string, unknown>>> => {
    if (!friendUserId || friendUserId === 'undefined') {
      throw new Error('friendUserId is required');
    }
    return apiClient.get(`/friends/${friendUserId}/details`);
  },

  blockFriend: (friendUserId: string): Promise<ApiResponse<void>> => {
    if (!friendUserId || friendUserId === 'undefined') {
      throw new Error('friendUserId is required');
    }
    return apiClient.post(`/friends/${friendUserId}/block`);
  },

  muteFriend: (friendUserId: string, mute = true): Promise<ApiResponse<void>> => {
    if (!friendUserId || friendUserId === 'undefined') {
      throw new Error('friendUserId is required');
    }
    return apiClient.post(`/friends/${friendUserId}/mute`, { mute });
  },

  sendTripInvite: (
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
  ): Promise<ApiResponse<Record<string, unknown>>> => {
    const rawUids =
      'friendUids' in data
        ? data.friendUids
        : data.friendUserId
          ? [data.friendUserId]
          : [];
    const friendUids = rawUids.filter(
      (uid) => Boolean(uid) && uid !== 'undefined',
    );
    if (!data?.tripId || data.tripId === 'undefined') {
      throw new Error('tripId is required');
    }
    if (friendUids.length === 0) {
      throw new Error('At least one friend UID is required');
    }
    const payload = validateContract(
      FriendTripInvitePayloadSchema,
      {
        tripId: data.tripId,
        friendUids,
        ...(data.message ? { message: data.message } : {}),
      },
      'POST /friends/trip-invite',
    );
    return apiClient.post('/friends/trip-invite', payload);
  },

  respondToTripInvite: (
    data:
      | {
          tripId: string;
          response: 'interested' | 'going' | 'maybe' | 'declined';
          inviterUid: string;
        }
      | {
          inviteId: string;
          tripId?: string;
          inviterUid?: string;
          status: 'going' | 'interested' | 'maybe' | 'declined';
        },
  ): Promise<ApiResponse<Record<string, unknown>>> => {
    const tripId = 'tripId' in data && data.tripId ? data.tripId : '';
    const response =
      'response' in data && data.response
        ? data.response
        : 'status' in data
          ? data.status
          : 'interested';
    const inviterUid = 'inviterUid' in data && data.inviterUid ? data.inviterUid : '';
    if (!tripId || tripId === 'undefined' || !inviterUid) {
      throw new Error('tripId and inviterUid are required to respond to trip invites');
    }
    const payload = validateContract(
      FriendTripInviteRespondPayloadSchema,
      { tripId, response, inviterUid },
      'POST /friends/trip-invite/respond',
    );
    return apiClient.post('/friends/trip-invite/respond', payload);
  },

  getMyTripInvites: (): Promise<ApiResponse<Array<Record<string, unknown>>>> =>
    apiClient.get('/friends/trip-invites'),
};
