import apiClient, { ApiResponse, PaginatedResponse } from './client';
import { IBankingDetails, IUser, IUserPreferences } from '@/types/user.types';

async function resolveAvatarBlob(
  fileOrUrl: File | Blob | string,
): Promise<{ blob: Blob; filename: string }> {
  if (typeof File !== 'undefined' && fileOrUrl instanceof File) {
    return {
      blob: fileOrUrl,
      filename: fileOrUrl.name || `profile-${Date.now()}.jpg`,
    };
  }
  if (typeof Blob !== 'undefined' && fileOrUrl instanceof Blob) {
    return { blob: fileOrUrl, filename: `profile-${Date.now()}.jpg` };
  }
  const uri = String(fileOrUrl);
  const extensionMatch = uri.match(/\.([a-zA-Z0-9]+)(\?.*)?$/);
  const rawExt = (
    extensionMatch ? extensionMatch[1].toLowerCase() : 'jpg'
  ).replace('jpeg', 'jpg');
  const ext = ['png', 'jpg', 'webp', 'heic'].includes(rawExt) ? rawExt : 'jpg';
  const res = await fetch(uri);
  const blob = await res.blob();
  return { blob, filename: `profile-${Date.now()}.${ext}` };
}

export interface ILinkedAccountsResponse {
  email?: { email?: string; verified?: boolean };
  google?: { email?: string; linked?: boolean };
  apple?: { email?: string; linked?: boolean };
}

export interface ICustomThemeData {
  id: string;
  name: string;
  description?: string;
  isActive?: boolean;
  tokens: {
    colors: Record<string, string>;
  };
  createdAt?: string;
  updatedAt?: string;
}

export interface IContrastValidationResult {
  ratio: number;
  wcagLevel: 'AAA' | 'AA' | 'FAIL';
}

export interface IUserConsentState {
  essential: true;
  location: boolean;
  camera: boolean;
  contacts: boolean;
  marketing: boolean;
  analytics: boolean;
  hasRecordedDecision: boolean;
  source: 'default' | 'banner' | 'settings';
  storage?: 'neondb' | 'mongodb_fallback' | 'postgres_preferences';
  updatedAt: string | null;
}

export interface IUpdateUserConsentPayload {
  location?: boolean;
  camera?: boolean;
  contacts?: boolean;
  marketing?: boolean;
  analytics?: boolean;
  source?: 'banner' | 'settings';
}

export const usersApi = {
  searchUsers: async (
    query: string,
    page = 1,
    limit = 10,
    signal?: AbortSignal,
  ): Promise<ApiResponse<PaginatedResponse<IUser>>> => {
    return apiClient.get('/users/search', {
      params: { query, page, limit },
      ...(signal ? { signal } : {}),
    });
  },

  updateBankingDetails: async (
    data: IBankingDetails,
  ): Promise<ApiResponse<{ user: IUser }>> => {
    return apiClient.put('/users/banking', data);
  },

  getLinkedAccounts: async (): Promise<
    ApiResponse<{ linkedAccounts: ILinkedAccountsResponse }>
  > => {
    return apiClient.get('/users/linked-accounts');
  },

  getPreferences: async (): Promise<
    ApiResponse<{ preferences: IUserPreferences }>
  > => {
    return apiClient.get('/users/preferences');
  },

  updatePreferences: async (
    data: Omit<Partial<IUserPreferences>, 'appearance' | 'notifications'> & {
      appearance?: Partial<NonNullable<IUserPreferences['appearance']>>;
      notifications?: Partial<IUserPreferences['notifications']>;
    } & Record<string, unknown>,
  ): Promise<ApiResponse<{ user: IUser }>> => {
    return apiClient.put('/users/preferences', data);
  },

  deactivateAccount: async (reason?: string): Promise<ApiResponse<void>> => {
    return apiClient.post('/users/deactivate', { reason });
  },

  deleteAccount: async (): Promise<ApiResponse<void>> => {
    return apiClient.delete('/users/account');
  },

  uploadProfilePicture: async (
    fileOrUrl: File | Blob | string,
  ): Promise<ApiResponse<{ photoURL: string; user?: IUser }>> => {
    const formData = new FormData();
    const { blob, filename } = await resolveAvatarBlob(fileOrUrl);
    formData.append('profilePicture', blob, filename);
    return apiClient.upload('/users/profile-picture', formData);
  },

  registerFCMToken: async (token: string): Promise<ApiResponse<void>> => {
    return apiClient.post('/users/fcm-token', { token });
  },

  reactivateAccount: async (): Promise<ApiResponse<void>> => {
    return apiClient.post('/users/reactivate');
  },

  getStats: async (): Promise<ApiResponse<Record<string, unknown>>> => {
    return apiClient.get('/users/stats');
  },

  getPublicProfile: async (
    userId: string,
  ): Promise<ApiResponse<{ user: IUser }>> => {
    if (!userId || userId === 'undefined' || userId === 'null') {
      throw new Error('Valid userId is required to get public profile');
    }
    return apiClient.get(`/users/${userId}`);
  },

  upgradeRole: async (
    userId: string,
    data: { role: string },
  ): Promise<ApiResponse<{ user: Pick<IUser, 'id' | '_id' | 'role' | 'roles' | 'activeMode'> }>> => {
    if (!userId || userId === 'undefined' || userId === 'null') {
      throw new Error('Valid userId is required to upgrade role');
    }
    return apiClient.put(`/users/${userId}/role`, data);
  },

  getProfile: async (): Promise<ApiResponse<{ user: IUser }>> => {
    return apiClient.get('/users/profile');
  },

  createCustomTheme: async (payload: {
    name: string;
    description?: string;
    tokens: { colors: Record<string, string> };
  }): Promise<ApiResponse<{ theme: ICustomThemeData }>> => {
    return apiClient.post('/users/appearance/custom-themes', payload);
  },

  updateCustomTheme: async (
    themeId: string,
    payload: {
      name?: string;
      description?: string;
      tokens?: { colors: Record<string, string> };
    },
  ): Promise<ApiResponse<{ theme: ICustomThemeData }>> => {
    return apiClient.patch(`/users/appearance/custom-themes/${themeId}`, payload);
  },

  deleteCustomTheme: async (themeId: string): Promise<ApiResponse<void>> => {
    return apiClient.delete(`/users/appearance/custom-themes/${themeId}`);
  },

  applyCustomTheme: async (
    themeId: string,
  ): Promise<ApiResponse<{ user: IUser }>> => {
    return apiClient.post(`/users/appearance/custom-themes/${themeId}/apply`, {});
  },

  validateContrast: async (
    color1: string,
    color2: string,
  ): Promise<ApiResponse<IContrastValidationResult>> => {
    return apiClient.post('/users/validate-contrast', { color1, color2 });
  },

  getConsent: async (signal?: AbortSignal): Promise<ApiResponse<{ consent: IUserConsentState }>> => {
    return apiClient.get('/users/consent', { signal });
  },

  updateConsent: async (
    payload: IUpdateUserConsentPayload,
  ): Promise<ApiResponse<{ consent: IUserConsentState }>> => {
    return apiClient.put('/users/consent', payload, { skipRetry: true, skipAuthRefresh: true });
  },

  exportMyData: async (): Promise<
    ApiResponse<{ archive: Record<string, unknown> }>
  > => {
    return apiClient.get('/users/export-data');
  },
};
