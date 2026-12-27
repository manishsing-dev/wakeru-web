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

export type ExpenseStopLike = Pick<IStop, '_id'> &
  Partial<Omit<IStop, '_id' | 'location'>> & {
    title?: string;
    location?: {
      lat?: number;
      lng?: number;
      formattedAddress?: string;
    };
  };

export function formatExpenseStopLabel(stop: ExpenseStopLike, tripTitle?: string): string {
  const normalized = { ...stop, name: stop.name ?? '' } as IStop;
  if (isPlaceholderStop(normalized, tripTitle)) {
    return 'General';
  }
  const explicitName = stop.name?.trim() || stop.title?.trim();
  if (explicitName) return explicitName;
  const city = stop.city?.trim();
  if (city) return city;
  const address = stop.location?.formattedAddress?.trim();
  if (address) return address;
  return 'General';
}

export function formatExpenseStopOptions(
  stops: ExpenseStopLike[],
  tripTitle?: string,
  baseCurrency = 'INR',
): Array<{ id: string; label: string; displayName: string; currency: string }> {
  const raw = stops.map((stop) => {
    const displayName = formatExpenseStopLabel(stop, tripTitle);
    const currency = stop.currency || baseCurrency;
    return {
      id: stop._id,
      displayName,
      currency,
      baseLabel: `${displayName} (${currency})`,
    };
  });

  const counts = new Map<string, number>();
  for (const item of raw) {
    counts.set(item.baseLabel, (counts.get(item.baseLabel) ?? 0) + 1);
  }
  const seen = new Map<string, number>();
  return raw.map((item) => {
    const total = counts.get(item.baseLabel) ?? 0;
    if (total <= 1) {
      return { id: item.id, label: item.baseLabel, displayName: item.displayName, currency: item.currency };
    }
    const idx = (seen.get(item.baseLabel) ?? 0) + 1;
    seen.set(item.baseLabel, idx);
    return {
      id: item.id,
      label: idx === 1 ? item.baseLabel : `${item.displayName} #${idx} (${item.currency})`,
      displayName: idx === 1 ? item.displayName : `${item.displayName} #${idx}`,
      currency: item.currency,
    };
  });
}

/** Display route order for repeated destination names without changing their stored IDs or names. */
export function formatPlannerStopOptions(stops: IStop[], tripTitle?: string) {
  return stops.flatMap((stop, index) => {
    const id = stop._id || stop.id;
    if (!id || isPlaceholderStop(stop, tripTitle)) return [];
    const country = stop.country?.trim() || stop.countryCode?.trim();
    const date = (value?: string) => /^\d{4}-\d{2}-\d{2}$/.test(value?.slice(0, 10) || '') ? value!.slice(0, 10) : '';
    const start = date(stop.startDate), end = date(stop.endDate);
    const dateRange = start && end && start !== end ? `${start} – ${end}` : start || end;
    return [{ id, label: [`Stop ${index + 1} · ${getStopDisplayLabel(stop, tripTitle)}`, country, dateRange].filter(Boolean).join(' · ') }];
  });
}
