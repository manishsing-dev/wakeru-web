import type { IStop } from '@/types/trip.types';

const GENERIC_PLACEHOLDER_STOP_NAMES = new Set([
  'primary stop',
  'trip day',
  'default stop',
  'unnamed stop',
  'no destination yet',
]);

/**
 * Returns true when a stop carries explicit place or map location fields,
 * distinguishing intentional stops from unlocated fallback placeholders
 * even if the user names a real destination the same as the trip title.
 */
export function hasRealStopLocation(stop: IStop): boolean {
  if (stop.city?.trim()) return true;
  if (stop.country?.trim()) return true;
  if (stop.location?.formattedAddress?.trim()) return true;
  const lat = stop.location?.lat;
  const lng = stop.location?.lng;
  if (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    (lat !== 0 || lng !== 0)
  ) {
    return true;
  }
  return false;
}

export function isPlaceholderStop(stop: IStop, tripTitle?: string): boolean {
  if (hasRealStopLocation(stop)) {
    return false;
  }
  const rawName = (stop.name || '').trim();
  if (!rawName) return true;
  const normalizedName = rawName.toLowerCase();
  if (GENERIC_PLACEHOLDER_STOP_NAMES.has(normalizedName)) {
    return true;
  }
  const normalizedTitle = (tripTitle || '').trim().toLowerCase();
  return Boolean(normalizedTitle && normalizedName === normalizedTitle);
}

export function getRealDestinationStops(
  stops: IStop[],
  tripTitle?: string,
): IStop[] {
  return stops.filter((stop) => !isPlaceholderStop(stop, tripTitle));
}

export function getStopDisplayLabel(stop: IStop, tripTitle?: string): string {
  const city = stop.city?.trim();
  if (city) return city;
  const address = stop.location?.formattedAddress?.trim();
  if (isPlaceholderStop(stop, tripTitle)) {
    return address || 'No destination yet';
  }
  return stop.name?.trim() || address || 'No destination yet';
}

export function formatTripHeaderDestinations(
  stops: IStop[],
  tripDestination?: string,
  tripTitle?: string,
): string {
  const realStops = getRealDestinationStops(stops, tripTitle);
  if (realStops.length > 0) {
    return realStops
      .map((stop) => getStopDisplayLabel(stop, tripTitle))
      .join(' · ');
  }
  return tripDestination?.trim() || 'Add a destination';
}
