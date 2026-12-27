import type { IItineraryActivity } from '../../../../types/travelPlan.types.ts';

export type BookingEditTarget = { type: NonNullable<IItineraryActivity['linkedBookingType']>; id: string };

export function isBookingOwnedActivity(activity: IItineraryActivity): boolean {
  return Boolean(activity.linkedBookingType || activity.linkedBookingId);
}

export function bookingEditTarget(activity: IItineraryActivity): BookingEditTarget | null {
  const { linkedBookingId, linkedBookingType } = activity;
  if (!linkedBookingId || !linkedBookingType || !['stay', 'flight', 'transport'].includes(linkedBookingType)) return null;
  return { type: linkedBookingType, id: linkedBookingId };
}

export function withLinkedActivityNotes(activity: IItineraryActivity, notes: string): IItineraryActivity {
  return { ...activity, notes: notes.trim() };
}

export function isBookingLinkConflict(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { status?: unknown; code?: unknown };
  return candidate.status === 409 && candidate.code === 'BOOKING_LINK_CONFLICT';
}

export function isValidLinkedBookingDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const timestamp = Date.parse(date + 'T00:00:00Z');
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === date;
}

export function isValidLinkedTransitTime(time: string): boolean {
  return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time);
}

/** Retain an editor's same-trip draft only for transient background read failure. */
export function mayRetainPlannerDraft(input: {
  error: unknown;
  authenticated: boolean;
  canEdit: boolean;
  tripId: string;
  tripRecordId?: string;
  planTripId?: string;
  placeholder: boolean;
}): boolean {
  if (!input.authenticated || !input.canEdit || input.placeholder ||
      input.tripRecordId !== input.tripId || input.planTripId !== input.tripId) return false;
  const error = input.error;
  if (!error || typeof error !== 'object') return false;
  const status = (error as { status?: unknown }).status;
  if (typeof status === 'number') return status === 0 || status === 429 || status >= 500 && status <= 599;
  return error instanceof TypeError;
}
