import { trustedReleaseLink } from '@/lib/trustedUpdateLink';
import { useQuery } from '@tanstack/react-query';
import { appReleaseApi, type IAppReleaseData } from '@/api/appRelease';

export const LATEST_RELEASE_QUERY_KEY = ['appRelease', 'latest'];

function buildUnavailableRelease(platform: string): IAppReleaseData {
  const normalized: 'android' | 'ios' | 'web' =
    platform === 'android' || platform === 'ios' ? platform : 'web';
  return {
    platform: normalized,
    available: false,
    version: null,
    buildNumber: null,
    downloadUrl: null,
    displayLabel: null,
    releaseNotes: null,
    isActive: false,
    releasedAt: null,
  };
}

export function useAppRelease(platform = 'web') {
  const query = useQuery({
    queryKey: [...LATEST_RELEASE_QUERY_KEY, platform],
    queryFn: async () => {
      const res = await appReleaseApi.getLatestRelease(platform);
      const release = res.data;
      if (res.success !== true || release?.platform !== platform || !release.isActive || !trustedReleaseLink(release.downloadUrl, platform)) return buildUnavailableRelease(platform);
      return release;
    },
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    retry: false,
  });

  const release = query.data || buildUnavailableRelease(platform);
  const isAvailable = Boolean(
    release.isActive && release.available !== false && release.version,
  );

  return {
    release,
    isAvailable,
    downloadUrl: isAvailable ? trustedReleaseLink(release.downloadUrl, platform) : null,
    version: isAvailable ? release.version : null,
    displayLabel:
      isAvailable
        ? release.displayLabel || `Wakeru (${release.version})`
        : 'Release unavailable',
    releaseNotes: release.releaseNotes ?? undefined,
    isLoading: query.isLoading,
    isError: query.isError,
    refetch: query.refetch,
  };
}
