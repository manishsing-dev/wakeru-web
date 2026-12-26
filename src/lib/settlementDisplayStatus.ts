export type SettlementDisplayStatus = 'ready' | 'loading' | 'unavailable' | 'stale';

/** An empty or missing snapshot is not evidence of zero while a request is in flight. */
export function settlementDisplayStatus(
  transactions: unknown,
  fetching: boolean,
  error: boolean,
  stale: boolean,
): SettlementDisplayStatus {
  if (error) return 'unavailable';
  if (fetching) return 'loading';
  if (!Array.isArray(transactions)) return 'unavailable';
  return stale ? 'stale' : 'ready';
}
