import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { communityApi, type CommunityFeedPagination } from '@/api/community';
import { queryKeys } from './queryKeys';
import { useRegionStore } from '@/stores/region.store';
import type {
  BlueprintVisibility,
  CloneBlueprintInput,
  CloneBlueprintResponse,
  CommunityBlueprint,
  CommunityFeedFilters,
  PublishBlueprintInput,
} from '@/types/community.types';

const STORAGE_COMMUNITY_FEED_PREFIX = 'wakeru_community_feed_';


function readCachedJson<T>(key: string): T | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return undefined;
    return JSON.parse(raw) as T;
  } catch {
    return undefined;
  }
}

function writeCachedJson(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // non-fatal storage error
  }
}

export function useCommunityBlueprints(filters?: CommunityFeedFilters) {
  const regionCode = useRegionStore((s) => s.regionCode) || 'IN';
  const cacheKey = `${STORAGE_COMMUNITY_FEED_PREFIX}${regionCode}_${JSON.stringify(filters || {})}`;
  const cached = readCachedJson<{
    blueprints: CommunityBlueprint[];
    pagination: Partial<CommunityFeedPagination>;
  }>(cacheKey);

  return useQuery({
    queryKey: [
      ...queryKeys.community.list(
        filters as Record<string, unknown> | undefined,
      ),
      regionCode,
    ],
    queryFn: async () => {
      try {
        const response = await communityApi.getFeed(filters);
        const payload = response.data || { blueprints: [], pagination: {} as Partial<CommunityFeedPagination> };
        writeCachedJson(cacheKey, payload);
        return payload;
      } catch (err) {
        if (cached) return cached;
        throw err;
      }
    },
    placeholderData: cached,
    staleTime: 2 * 60 * 1000,
  });
}

export function useMyCommunityBlueprints() {
  return useQuery({
    queryKey: queryKeys.community.mine,
    queryFn: async () => {
      const response = await communityApi.getMine();
      return response.data?.blueprints || [];
    },
    staleTime: 60 * 1000,
  });
}

export function useBlueprintDetail(slug?: string) {
  const normalizedSlug = String(slug || '')
    .trim()
    .toLowerCase();
  // Private-link and removed templates must not reappear from local storage.
  return useQuery({
    queryKey: queryKeys.community.detail(normalizedSlug),
    queryFn: async () => {
      const response = await communityApi.getBySlug(normalizedSlug);
      return response.data?.blueprint ?? null;
    },
    enabled: Boolean(normalizedSlug),
    staleTime: 0,
    gcTime: 0,
  });
}

export function usePublishTripBlueprint(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: PublishBlueprintInput) => {
      const response = await communityApi.publishFromTrip(tripId, input);
      return response.data?.blueprint;
    },
    onSuccess: (bp) => {
      if (bp?.slug) {
        queryClient.setQueryData(queryKeys.community.detail(bp.slug), bp);
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.community.all });
    },
  });
}

export function useCloneBlueprint(slug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: CloneBlueprintInput) => {
      const response = await communityApi.cloneBlueprint(slug, input);
      return response.data as CloneBlueprintResponse;
    },
    onSuccess: (data) => {
      if (data?.trip?._id) {
        queryClient.setQueryData(
          queryKeys.trips.detail(data.trip._id),
          data.trip,
        );
        if (data.travelPlan) {
          queryClient.setQueryData(
            [...queryKeys.trips.detail(data.trip._id), 'plan'],
            data.travelPlan,
          );
        }
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.trips.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.trips.latest });
      void queryClient.invalidateQueries({ queryKey: queryKeys.expenses.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.community.all });
    },
  });
}

export function useUpdateBlueprintVisibility(slug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (visibility: BlueprintVisibility) => {
      const response = await communityApi.updateVisibility(slug, visibility);
      return response.data?.blueprint;
    },
    onSuccess: (bp) => {
      if (bp) {
        queryClient.setQueryData(queryKeys.community.detail(slug), bp);
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.community.all });
    },
  });
}

export function useDeleteBlueprint(slug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      await communityApi.deleteBlueprint(slug);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.community.all });
    },
  });
}
