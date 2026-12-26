/** Use authoritative entitlement only; a missing/failed lookup never invents a quota. */
export function isStopQuotaReached(
  mode: 'add' | 'edit',
  count: number,
  total: number | null,
  hasEntitlement: boolean,
): boolean {
  return mode === 'add' && hasEntitlement && typeof total === 'number'
    && Number.isFinite(total) && total >= 0 && count >= total;
}
