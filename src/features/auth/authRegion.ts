import { getRegionCode, type RegionCode } from '@/api/client';
import { setActiveQueryScope } from '@/lib/queryScope';
import { isValidRegionCode, useRegionStore } from '@/stores/region.store';
import type { IUserPreferences } from '@/types/user.types';

/** Call only after a current, authenticated backend identity has been verified.
 * The server's canonical region is independent of optional preferences. */
export function applyAuthenticatedRegion(
  userId: string,
  serverRegion: unknown,
  preferences?: Partial<IUserPreferences>,
): RegionCode | undefined {
  const verifiedRegion = isValidRegionCode(serverRegion) ? serverRegion : undefined;
  // Preserve the legacy absent-field scope fallback; an explicitly malformed
  // response instead gets a non-region scope sentinel so normalization cannot
  // accidentally turn invalid input into a usable regional authority. Never
  // write an inferred or invalid region to the store, cookie or AuthContext.
  setActiveQueryScope(userId, verifiedRegion ?? (serverRegion === undefined ? getRegionCode() : 'UNVERIFIED'));
  if (verifiedRegion || preferences) {
    useRegionStore.getState().syncFromPreferences({
      currency: preferences?.defaultCurrency,
      language: preferences?.language,
      timezone: preferences?.timezone,
      regionCode: verifiedRegion,
    });
  }
  return verifiedRegion;
}

/** A delayed preferences response may hydrate formatting, not change the
 * authenticated region. Explicit region-setting controls remain unchanged. */
export function hydrateNonAuthorityRegionalPreferences(prefs: Record<string, unknown>): void {
  useRegionStore.getState().syncFromPreferences({
    currency: typeof prefs.defaultCurrency === 'string' ? prefs.defaultCurrency :
      typeof prefs.currency === 'string' ? prefs.currency : undefined,
    language: typeof prefs.language === 'string' ? prefs.language : undefined,
    timezone: typeof prefs.timezone === 'string' ? prefs.timezone : undefined,
  });
}
