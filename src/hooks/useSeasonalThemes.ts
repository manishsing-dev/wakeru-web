import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  seasonalThemesApi,
  type SeasonalThemeMutationInput,
} from '@/api/seasonalThemes';
import { useAuth } from '@/features/auth/AuthContext';
import { showToast } from '@/stores/toast.store';
import { queryKeys } from './queryKeys';

export function usePublicLandingSeasonalTheme() {
  return useQuery({
    queryKey: queryKeys.seasonalThemes.publicLanding,
    retry: false,
    staleTime: 15_000,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      try {
        const res = await seasonalThemesApi.getPublicLandingTheme();
        return res.data?.theme ?? null;
      } catch {
        // Fall back silently to default landing hero if seasonal theme endpoint is unreachable
        return null;
      }
    },
  });
}

export function useDashboardSeasonalTheme(enabled = true) {
  const { isAuthenticated, isInitialized } = useAuth();
  return useQuery({
    queryKey: queryKeys.seasonalThemes.dashboard,
    enabled: isInitialized && isAuthenticated && enabled,
    retry: false,
    staleTime: 15_000,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      try {
        const res = await seasonalThemesApi.getDashboardTheme();
        return res.data?.theme ?? null;
      } catch {
        return null;
      }
    },
  });
}

export function useAdminSeasonalCatalog() {
  const { isAuthenticated, isInitialized } = useAuth();
  return useQuery({
    queryKey: queryKeys.seasonalThemes.adminCatalog,
    enabled: isInitialized && isAuthenticated,
    retry: false,
    queryFn: async () => {
      const res = await seasonalThemesApi.adminListCatalog();
      return res.data!;
    },
  });
}

export function useCreateSeasonalTheme() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: SeasonalThemeMutationInput) =>
      seasonalThemesApi.adminCreate(payload),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: queryKeys.seasonalThemes.all });
      showToast.success('Seasonal Theme Saved', 'Draft or scheduled theme saved.');
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : 'Unable to create seasonal theme.';
      showToast.error('Save Failed', msg);
    },
  });
}

export function useUpdateSeasonalTheme() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: string;
      payload: Partial<SeasonalThemeMutationInput>;
    }) => seasonalThemesApi.adminUpdate(id, payload),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: queryKeys.seasonalThemes.all });
      showToast.success('Seasonal Theme Updated', 'Changes saved.');
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : 'Unable to update seasonal theme.';
      showToast.error('Update Failed', msg);
    },
  });
}

export function useUploadSeasonalWallpaper() {
  return useMutation({
    mutationFn: (file: File) => seasonalThemesApi.adminUploadWallpaper(file),
    onError: (err) => {
      const msg = err instanceof Error ? err.message : 'Wallpaper upload failed.';
      showToast.error('Upload Rejected', msg);
    },
  });
}

export function usePublishSeasonalTheme() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      startsAt,
      endsAt,
    }: {
      id: string;
      startsAt?: string | null;
      endsAt?: string | null;
    }) => seasonalThemesApi.adminPublish(id, { startsAt, endsAt }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: queryKeys.seasonalThemes.all });
      showToast.success('Seasonal Theme Published', 'Live seasonal configuration updated.');
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : 'Publish failed.';
      showToast.error('Publish Blocked', msg);
    },
  });
}

export function useDisableSeasonalTheme() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => seasonalThemesApi.adminDisable(id),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: queryKeys.seasonalThemes.all });
      showToast.success('Seasonal Theme Disabled', 'Default surface appearance restored.');
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : 'Unable to disable seasonal theme.';
      showToast.error('Disable Failed', msg);
    },
  });
}

export function useRollbackSeasonalTheme() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, restoreThemeId }: { id: string; restoreThemeId?: string }) =>
      seasonalThemesApi.adminRollback(id, restoreThemeId),
    onSuccess: async (_data, vars) => {
      await qc.invalidateQueries({ queryKey: queryKeys.seasonalThemes.all });
      showToast.success(
        'Theme Rolled Back',
        vars.restoreThemeId
          ? 'Restored selected previous theme.'
          : 'Reverted cleanly to normal default.',
      );
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : 'Rollback failed.';
      showToast.error('Rollback Failed', msg);
    },
  });
}
