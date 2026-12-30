import type { Business } from '../types/local.types';

export type DiscoveryListScope = { userId: string; region: string; revision: number };
const regions = new Set(['IN', 'US', 'EU', 'SEA']);

/** Anonymous discovery intentionally follows the hydrated marketplace choice,
 * not a previous signed-in account's remembered authoritative region. */
export function discoveryListScope(scope: DiscoveryListScope, requestedRegion: string): DiscoveryListScope {
  return scope.userId === 'anon' ? {...scope, region: requestedRegion} : scope;
}

export function sameDiscoveryListScope(a: DiscoveryListScope, b: DiscoveryListScope): boolean {
  return regions.has(a.region) && a.userId === b.userId && a.region === b.region && a.revision === b.revision;
}

/** Exact backend success envelope; an empty array can be genuine, but a
 * missing/malformed/mixed regional receipt can never become zero venues. */
export function verifiedDiscoveryList(raw: unknown, region: string): Business[] | null {
  if (!regions.has(region) || !raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const value = raw as Record<string, unknown>;
  if (value.success !== true || !Array.isArray(value.data)) return null;
  if (!value.data.every(row => row && typeof row === 'object' && !Array.isArray(row) &&
    typeof row.id === 'string' && row.id.length > 0 && row.id.length <= 128 &&
    row.id.trim() === row.id && row.regionCode === region)) return null;
  return value.data as Business[];
}
