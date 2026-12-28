import { ITINERARY_REVISION_PROTOCOL } from '../../../../lib/itineraryRevisionReceipt.ts';

/** Review context for a version-fenced server operation. */
export interface ItineraryEditReview {
  tripId: string;
  version?: number;
  canEdit: boolean;
  protocol?: string;
  accountId: string;
  region: string;
  scopeRevision: number;
}

export function itineraryEditBlock(
  reviewed: ItineraryEditReview | null,
  current: ItineraryEditReview,
): string | null {
  if (!current.canEdit || !reviewed?.canEdit) return 'This itinerary is read-only for your current role.';
  if (current.accountId === 'anon' || !current.accountId || reviewed.accountId !== current.accountId ||
      reviewed.region !== current.region || reviewed.scopeRevision !== current.scopeRevision) {
    return 'Your account or region changed. Reopen the itinerary before editing.';
  }
  if (reviewed.protocol !== ITINERARY_REVISION_PROTOCOL || current.protocol !== ITINERARY_REVISION_PROTOCOL) {
    return 'Safe itinerary editing is unavailable on this server. Refresh after the upgrade.';
  }
  if (reviewed.tripId !== current.tripId) return 'The trip changed. Reopen the itinerary before editing.';
  if (!Number.isSafeInteger(reviewed.version) || (reviewed.version ?? 0) < 1 ||
      !Number.isSafeInteger(current.version) || (current.version ?? 0) < 1) {
    return 'The current itinerary version is unavailable. Refresh the itinerary before editing.';
  }
  if (reviewed.version !== current.version) return 'The itinerary changed since you opened this action. Close it and review the refreshed schedule before trying again.';
  return null;
}
