import apiClient, { ApiResponse } from './client';

export interface IAppReleaseData {
  _id?: string;
  id?: string;
  platform: 'android' | 'ios' | 'web';
  available?: boolean;
  version: string | null;
  buildNumber?: number | null;
  downloadUrl: string | null;
  displayLabel?: string | null;
  releaseNotes?: string | null;
  isActive: boolean;
  forceUpdate?: boolean;
  minSupportedVersion?: string | null;
  releasedAt: string | null;
}

export const appReleaseApi = {
  getLatestRelease: async (
    platform = 'web',
  ): Promise<ApiResponse<IAppReleaseData>> => {
    return apiClient.get('/app-release/latest', {
      params: { platform },
    });
  },

  adminListReleases: async (): Promise<ApiResponse<IAppReleaseData[]>> => {
    return apiClient.get('/app-release/admin/all');
  },

  adminPublishRelease: async (payload: {
    platform?: 'android' | 'ios' | 'web';
    version: string;
    buildNumber?: number;
    downloadUrl: string;
    displayLabel?: string;
    releaseNotes?: string;
    isActive?: boolean;
    forceUpdate?: boolean;
    broadcastNotification?: boolean;
  }): Promise<ApiResponse<IAppReleaseData>> => {
    return apiClient.post('/app-release/admin/publish', payload);
  },
};
