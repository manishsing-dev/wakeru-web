/**
 * Tracks the active signed-in user identity and region so private React Query
 * keys stay isolated across accounts and regions even before asynchronous cache
 * cleanup completes.
 */

export interface QueryScope {
  readonly userId: string;
  readonly region: string;
}

let activeUserId: string | null = null;
let activeRegionCode: string = 'IN';

export function setActiveQueryScope(
  userId: string | null | undefined,
  regionCode?: string | null,
): void {
  activeUserId = userId ? String(userId).trim() || null : null;
  if (typeof regionCode === 'string' && regionCode.trim()) {
    activeRegionCode = regionCode.trim().toUpperCase();
  }
}

export function setActiveQueryRegion(regionCode: string | null | undefined): void {
  if (typeof regionCode === 'string' && regionCode.trim()) {
    activeRegionCode = regionCode.trim().toUpperCase();
  }
}

export function getActiveQueryScope(): QueryScope {
  return {
    userId: activeUserId || 'anon',
    region: activeRegionCode,
  };
}
