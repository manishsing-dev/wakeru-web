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
let scopeRevision = 0;
export const getActiveQueryScopeRevision = () => scopeRevision;

export function setActiveQueryScope(
  userId: string | null | undefined,
  regionCode?: string | null,
): void {
  const nextUser = userId ? String(userId).trim() || null : null;
  const nextRegion=typeof regionCode === 'string' && regionCode.trim()?regionCode.trim().toUpperCase():activeRegionCode;
  if(nextUser!==activeUserId || nextRegion!==activeRegionCode)scopeRevision++;
  activeUserId=nextUser;activeRegionCode=nextRegion;
}

export function setActiveQueryRegion(regionCode: string | null | undefined): void {
  if (typeof regionCode === 'string' && regionCode.trim()) {
    const next=regionCode.trim().toUpperCase();
    if(next!==activeRegionCode)scopeRevision++;
    activeRegionCode = next;
  }
}

export function getActiveQueryScope(): QueryScope {
  return {
    userId: activeUserId || 'anon',
    region: activeRegionCode,
  };
}
