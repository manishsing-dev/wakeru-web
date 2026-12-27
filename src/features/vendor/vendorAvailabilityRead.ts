type Row = { id: string };

function record(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function verifiedRows<T extends Row>(
  response: unknown,
  check: (row: Record<string, unknown>) => boolean,
): T[] {
  if (!record(response) || response.success !== true || !Array.isArray(response.data)) {
    throw new Error('The schedule response could not be verified.');
  }
  const ids = new Set<string>();
  for (const row of response.data) {
    if (!record(row) || typeof row.id !== 'string' || !row.id.trim() || ids.has(row.id) || !check(row)) {
      throw new Error('The schedule contains invalid or duplicate records.');
    }
    ids.add(row.id);
  }
  return response.data as T[];
}

export function dateOnly(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:$|T)/.test(value)) return null;
  const day = value.slice(0, 10);
  const date = new Date(day + 'T00:00:00.000Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day ? day : null;
}

export function isScopedService(row: Record<string, unknown>, businessId: string): boolean {
  return (row.businessId === undefined || row.businessId === businessId) &&
    (typeof row.serviceName === 'string' || typeof row.name === 'string');
}

export function isScopedOverride(row: Record<string, unknown>, businessId: string): boolean {
  const start = dateOnly(row.startDate);
  const end = dateOnly(row.endDate);
  const nullableCount = (value: unknown) => value == null || (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0);
  return (row.businessId === undefined || row.businessId === businessId) &&
    (row.serviceId == null || typeof row.serviceId === 'string') &&
    start !== null && end !== null && end > start &&
    typeof row.isBlocked === 'boolean' && nullableCount(row.priceOverrideMinor) &&
    nullableCount(row.unitsAvailableOverride);
}

export function isScopedSlot(row: Record<string, unknown>, serviceId: string): boolean {
  const count = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
  return (row.serviceId === undefined || row.serviceId === serviceId) &&
    dateOnly(row.slotDate) !== null && typeof row.startTime === 'string' &&
    (row.endTime == null || typeof row.endTime === 'string') &&
    count(row.totalSeats) && count(row.availableSeats) &&
    (row.heldSeats == null || count(row.heldSeats)) &&
    (row.bookedSeats == null || count(row.bookedSeats));
}

export type SlotDraftResult =
  | { ok: true; slot: { slotDate: string; startTime: string; endTime?: string; totalSeats: number; isBlocked: false } }
  | { ok: false; error: string };

export function validateSlotDraft(
  slotDate: string,
  startTime: string,
  endTime: string,
  seats: string,
): SlotDraftResult {
  if (!dateOnly(slotDate) || slotDate.length !== 10) return { ok: false, error: 'Choose a valid slot date.' };
  const validTime = (value: string) => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
  if (!validTime(startTime)) return { ok: false, error: 'Enter a valid start time.' };
  if (endTime && (!validTime(endTime) || endTime <= startTime)) {
    return { ok: false, error: 'End time must be later than start time on the same date.' };
  }
  if (!/^\d+$/.test(seats) || Number(seats) < 1 || Number(seats) > 1000) {
    return { ok: false, error: 'Total seats must be a whole number from 1 to 1000.' };
  }
  return {
    ok: true,
    slot: { slotDate, startTime, ...(endTime ? { endTime } : {}), totalSeats: Number(seats), isBlocked: false },
  };
}
