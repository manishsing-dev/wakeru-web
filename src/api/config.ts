import apiClient, { ApiResponse } from './client';
import type { PlatformFlags, RegionLaunchConfig } from '@/types/local.types';

export const configApi = {
  getPlatformFlags: async (): Promise<ApiResponse<PlatformFlags>> => {
    return apiClient.get('/config/flags');
  },

  adminGetPlatformFlags: async (): Promise<ApiResponse<PlatformFlags>> => {
    return apiClient.get('/admin/flags');
  },

  adminUpdatePlatformFlags: async (updates: {
    adsEnabled?: boolean;
    marketplaceEnabled?: boolean;
    vendorRegistrationEnabled?: boolean;
    vendorContactVerificationChannel?: PlatformFlags['vendorContactVerificationChannel'];
  }): Promise<ApiResponse<PlatformFlags>> => {
    return apiClient.patch('/admin/flags', updates);
  },

  adminGetRegions: async (): Promise<ApiResponse<RegionLaunchConfig[]>> => {
    return apiClient.get('/admin/regions');
  },

  adminUpdateRegionFlags: async (
    regionCode: string,
    updates: Partial<
      Pick<
        RegionLaunchConfig,
        'marketplaceEnabled' | 'checkoutEnabled' | 'isActive' | 'readOnlyMode'
      >
    >,
  ): Promise<ApiResponse<RegionLaunchConfig>> => {
    return apiClient.patch(
      `/admin/regions/${encodeURIComponent(regionCode)}`,
      updates,
    );
  },
};
