/** Missing, stale, or mismatched inventory responses are not evidence of available inventory. */
type AvailabilityRequest = {
  businessId: string;
  serviceId: string;
  checkIn: string;
  checkOut: string;
  unitsNeeded: number;
};

function exactUtcDate(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(value+'T00:00:00.000Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === value ? date.toISOString() : null;
}

export function validMarketplaceAvailabilityRequest(request: AvailabilityRequest): boolean {
  const start = exactUtcDate(request.checkIn), end = exactUtcDate(request.checkOut);
  return Boolean(request.businessId && request.serviceId && start && end && start < end && Number.isSafeInteger(request.unitsNeeded) && request.unitsNeeded > 0 && request.unitsNeeded <= 100000);
}

export function verifiedMarketplaceAvailability(response: unknown, request: AvailabilityRequest, now = Date.now()) {
  if (!validMarketplaceAvailabilityRequest(request) || !response || typeof response !== 'object') return null;
  const envelope = response as Record<string,unknown>;
  if (envelope.success !== true || !envelope.data || typeof envelope.data !== 'object') return null;
  const data = envelope.data as Record<string,unknown>;
  if (data.businessId !== request.businessId || data.serviceId !== request.serviceId || data.unitsNeeded !== request.unitsNeeded ||
      data.startAt !== exactUtcDate(request.checkIn) || data.endAt !== exactUtcDate(request.checkOut) ||
      data.availabilityBasis !== 'UNRESERVED_CONSERVATIVE_SNAPSHOT' || data.priceBasis !== 'UNIT_RATE_NOT_FINAL_QUOTE' ||
      typeof data.available !== 'boolean' || typeof data.blocked !== 'boolean' ||
      typeof data.checkedAt !== 'string' || typeof data.currency !== 'string' || !/^[A-Z]{3}$/.test(data.currency)) return null;
  const checkedAt = Date.parse(data.checkedAt);
  // Reject stale results and materially future-dated receipts.
  if (!Number.isFinite(checkedAt) || now - checkedAt > 30_000 || checkedAt - now > 5_000) return null;
  const count = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
  if (!count(data.totalInventory) || !count(data.availableUnits) || !count(data.bookedUnits) || !count(data.heldUnits) ||
      !Number.isSafeInteger(data.bookedUnits + data.heldUnits)) return null;
  const expected = data.blocked ? 0 : Math.max(0,data.totalInventory-data.bookedUnits-data.heldUnits);
  if (data.availableUnits !== expected || data.available !== (!data.blocked && expected >= request.unitsNeeded)) return null;
  return { available: data.available, availableUnits: data.availableUnits, checkedAt: data.checkedAt, currency: data.currency };
}
