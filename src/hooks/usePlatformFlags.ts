import { useSyncExternalStore } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { configApi } from '@/api/config';
import type { PlatformFlags, RegionLaunchConfig } from '@/types/local.types';
import { showToast } from '@/stores/toast.store';

export const PLATFORM_FLAGS_QUERY_KEY = ['platform', 'flags'];
export const ADMIN_REGIONS_QUERY_KEY = ['admin', 'regions'];
const STORAGE_KEY = 'wakeru_platform_flags_v1';

const DEFAULT_FLAGS: PlatformFlags = {
  adsEnabled: false,
  marketplaceEnabled: false,
  vendorRegistrationEnabled: true,
  vendorContactVerificationChannel: 'email',
};

export function getCachedPlatformFlags(): PlatformFlags {
  if (typeof window === 'undefined') return DEFAULT_FLAGS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_FLAGS;
    const stored = JSON.parse(raw) as Partial<PlatformFlags>;
    if (typeof stored.adsEnabled === 'boolean') {
      return {
        adsEnabled: stored.adsEnabled,
        marketplaceEnabled: Boolean(stored.marketplaceEnabled),
        vendorRegistrationEnabled:
          typeof stored.vendorRegistrationEnabled === 'boolean'
            ? stored.vendorRegistrationEnabled
            : true,
        updatedAt: stored.updatedAt,
        vendorContactVerificationChannel: stored.vendorContactVerificationChannel === 'sms' ? 'sms' : 'email',
      };
    }
  } catch {
    // ignore storage failures
  }
  return DEFAULT_FLAGS;
}

export function setCachedPlatformFlags(flags: PlatformFlags): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        adsEnabled: Boolean(flags.adsEnabled),
        marketplaceEnabled: Boolean(flags.marketplaceEnabled),
        vendorRegistrationEnabled:
          typeof flags.vendorRegistrationEnabled === 'boolean'
            ? flags.vendorRegistrationEnabled
            : true,
        updatedAt: flags.updatedAt,
        vendorContactVerificationChannel: flags.vendorContactVerificationChannel === 'sms' ? 'sms' : 'email',
      }),
    );
  } catch {
    // ignore storage failures
  }
}

const emptySubscribe = () => () => {};
const getClientHydrated = () => true;
const getServerHydrated = () => false;

export function usePlatformFlags() {
  const hydrated = useSyncExternalStore(emptySubscribe, getClientHydrated, getServerHydrated);

  const { data, isLoading, refetch } = useQuery({
    queryKey: PLATFORM_FLAGS_QUERY_KEY,
    queryFn: async () => {
      try {
        const res = await configApi.getPlatformFlags();
        const flags = res?.data;
        if (flags) {
          setCachedPlatformFlags(flags);
          return flags;
        }
      } catch {
        // Fallback to cached flags when unreachable
      }
      return getCachedPlatformFlags();
    },
    staleTime: 5 * 60_000,
    gcTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const flags = data ?? (hydrated ? getCachedPlatformFlags() : DEFAULT_FLAGS);

  return {
    flags,
    adsEnabled: Boolean(flags.adsEnabled),
    marketplaceEnabled: Boolean(flags.marketplaceEnabled),
    vendorRegistrationEnabled: flags.vendorRegistrationEnabled !== false,
    vendorContactVerificationChannel: flags.vendorContactVerificationChannel === 'sms' ? 'sms' as const : 'email' as const,
    isLoading,
    refetch,
  };
}

export function useAdminUpdatePlatformFlags() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (updates: {
      adsEnabled?: boolean;
      marketplaceEnabled?: boolean;
      vendorRegistrationEnabled?: boolean;
      vendorContactVerificationChannel?: PlatformFlags['vendorContactVerificationChannel'];
    }) => {
      const res = await configApi.adminUpdatePlatformFlags(updates);
      return res.data;
    },
    onSuccess: (updated) => {
      if (updated) {
        setCachedPlatformFlags(updated);
        queryClient.setQueryData(PLATFORM_FLAGS_QUERY_KEY, updated);
      }
      void queryClient.invalidateQueries({ queryKey: PLATFORM_FLAGS_QUERY_KEY });
      showToast.success('Platform Flags Updated', 'Live app controls saved.');
    },
    onError: (err) => {
      showToast.error(
        'Update Failed',
        err instanceof Error ? err.message : 'Could not update platform flags.',
      );
    },
  });
}

export function useAdminRegions() {
  return useQuery({
    queryKey: ADMIN_REGIONS_QUERY_KEY,
    queryFn: async (): Promise<RegionLaunchConfig[]> => {
      try {
        const res = await configApi.adminGetRegions();
        return Array.isArray(res?.data) ? res.data : [];
      } catch {
        return [];
      }
    },
    staleTime: 30 * 1000,
  });
}

export function useAdminUpdateRegionFlags() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: {
      regionCode: string;
      updates: Partial<
        Pick<
          RegionLaunchConfig,
          'marketplaceEnabled' | 'checkoutEnabled' | 'isActive' | 'readOnlyMode'
        >
      >;
    }) => {
      const res = await configApi.adminUpdateRegionFlags(
        input.regionCode,
        input.updates,
      );
      return res.data;
    },
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: ADMIN_REGIONS_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: PLATFORM_FLAGS_QUERY_KEY });
      showToast.success(
        'Region Flags Updated',
        `${updated?.regionCode || 'Region'} rollout state saved.`,
      );
    },
    onError: (err) => {
      showToast.error(
        'Region Update Failed',
        err instanceof Error
          ? err.message
          : 'Could not update regional launch flags.',
      );
    },
  });
}
