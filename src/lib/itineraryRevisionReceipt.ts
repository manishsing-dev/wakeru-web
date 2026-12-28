/** The reviewed itinerary contract intentionally fails closed on older servers. */
export const ITINERARY_REVISION_PROTOCOL = 'reviewed-v1';

export function confirmedItineraryRevision(
  raw: unknown, tripId: string, expectedVersion: number, allowNoChange = false,
): boolean {
  if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1 || !raw || typeof raw !== 'object') return false;
  const response = raw as { success?: unknown; status?: unknown; data?: unknown };
  if ((response.success !== undefined && response.success !== true) || (response.status !== undefined && response.status !== 'success')) return false;
  if (response.success !== true && response.status !== 'success') return false;
  if (!response.data || typeof response.data !== 'object') return false;
  const wrapper = response.data as { plan?: unknown };
  const plan = (wrapper.plan ?? wrapper) as { tripId?: unknown; version?: unknown; itineraryRevisionProtocol?: unknown };
  return plan.tripId === tripId && plan.itineraryRevisionProtocol === ITINERARY_REVISION_PROTOCOL &&
    Number.isSafeInteger(plan.version) &&
    (plan.version === expectedVersion + 1 || (allowNoChange && plan.version === expectedVersion));
}
