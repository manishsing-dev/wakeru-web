import type {
  IAccommodationDetail,
  IFlightDetail,
  IItineraryActivity,
  IItineraryDay,
  ITransportDetail,
} from '@/types/travelPlan.types';
import type { IStop } from '@/types/trip.types';

export type TimelineDayScope = 'trip' | 'pre_trip' | 'post_trip';

export function timelineLabel({ scope, dayNumber }: Pick<ChronologicalTimelineEntry, 'scope' | 'dayNumber'>) {
  return scope === 'trip' ? `Day ${dayNumber}` : scope === 'pre_trip' ? 'Pre-trip' : 'Post-trip';
}

export function initialTripDate(start: string, end: string | undefined, today: string) {
  const first = start?.slice(0, 10) || today;
  return today >= first && today <= (end?.slice(0, 10) || first) ? today : first;
}

export interface ChronologicalTimelineEntry {
  key: string;
  date: string;
  day?: IItineraryDay;
  stop?: IStop;
  dayNumber: number;
  scope: TimelineDayScope;
  destination: string;
  isPlanned: boolean;
}

export interface TimelineBuildResult {
  entries: ChronologicalTimelineEntry[];
  tripDaysTotal: number;
  tripDaysPlanned: number;
  outsideDaysCount: number;
  outsideDaysPlanned: number;
}

function addDaysIso(isoDate: string, daysToAdd: number): string {
  const base = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(base.getTime())) return isoDate.slice(0, 10);
  base.setUTCDate(base.getUTCDate() + daysToAdd);
  return base.toISOString().slice(0, 10);
}

function diffDaysInclusive(startIso?: string, endIso?: string): number {
  if (!startIso || !endIso) return 1;
  const s = new Date(`${startIso.slice(0, 10)}T00:00:00Z`).getTime();
  const e = new Date(`${endIso.slice(0, 10)}T00:00:00Z`).getTime();
  if (!Number.isFinite(s) || !Number.isFinite(e) || e < s) return 1;
  return Math.min(Math.floor((e - s) / 86_400_000) + 1, 31);
}

function normalizePlace(value?: string): string {
  return value?.trim().toLocaleLowerCase() ?? '';
}

function isRealPlaceName(value: string | undefined, tripTitle?: string): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed === 'Trip day' || trimmed === 'Primary Stop' || trimmed === 'No destination yet') {
    return false;
  }
  if (tripTitle && normalizePlace(trimmed) === normalizePlace(tripTitle)) {
    return false;
  }
  return true;
}

type BookingStatusLists = {
  flights?: IFlightDetail[];
  accommodations?: IAccommodationDetail[];
  transports?: ITransportDetail[];
};

/** A current linked booking status takes precedence over a historical activity snapshot. */
export function linkedActivityIsCancelled(activity: IItineraryActivity, bookings: BookingStatusLists = {}): boolean {
  const candidates = activity.linkedBookingType === 'flight' ? bookings.flights :
    activity.linkedBookingType === 'stay' ? bookings.accommodations :
    activity.linkedBookingType === 'transport' ? bookings.transports : undefined;
  const linked = activity.linkedBookingId
    ? candidates?.find(item => item._id === activity.linkedBookingId) : undefined;
  return String(linked?.status ?? activity.linkedBookingStatus ?? '').toLowerCase() === 'cancelled';
}

function hasDayContent(dayObj?: IItineraryDay, bookings: BookingStatusLists = {}): boolean {
  return Boolean(
    dayObj &&
      ((dayObj.activities && dayObj.activities.some(activity => !linkedActivityIsCancelled(activity, bookings))) ||
        dayObj.morningActivity ||
        dayObj.afternoonActivity ||
        dayObj.sunsetActivity ||
        dayObj.eveningActivity ||
        dayObj.theme),
  );
}

function findMatchedStop(
  orderedStops: IStop[],
  dayIso: string,
  dayObj?: IItineraryDay,
): IStop | undefined {
  return orderedStops.find((candidate) => {
    if (dayObj?.stopId) return (candidate._id || candidate.id) === dayObj.stopId;
    const stopDate = candidate.startDate?.slice(0, 10);
    if (stopDate && stopDate === dayIso) return true;
    const dayPlace = normalizePlace(dayObj?.destination || dayObj?.location);
    return (
      Boolean(dayPlace) &&
      [candidate.name, candidate.city].some((place) => normalizePlace(place) === dayPlace)
    );
  });
}

/**
 * WAK-31: Builds strictly chronological itinerary days without inventing spurious dates beyond
 * `tripStartDate..tripEndDate` when pre-/post-trip logistics dates exist.
 */
export function buildChronologicalTimelineEntries(params: {
  tripStartDate: string;
  tripEndDate?: string;
  days: IItineraryDay[];
  orderedStops: IStop[];
  tripTitle?: string;
  bookings?: BookingStatusLists;
}): TimelineBuildResult {
  const { tripStartDate, tripEndDate, days, orderedStops, tripTitle, bookings } = params;
  const startIso = tripStartDate
    ? tripStartDate.slice(0, 10)
    : new Date().toISOString().slice(0, 10);
  const spanCount = diffDaysInclusive(startIso, tripEndDate);
  const endWindowIso = addDaysIso(startIso, spanCount - 1);

  const byDate = new Map<string, IItineraryDay>();
  const unlinkedDays: IItineraryDay[] = [];
  for (const d of days) {
    const iso = d.date ? d.date.slice(0, 10) : '';
    if (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso)) {
      if (!byDate.has(iso)) byDate.set(iso, d);
    } else {
      unlinkedDays.push(d);
    }
  }

  // Only cover the explicit trip date span plus any undated legacy entries (never extra dated rows).
  const coreSpan = Math.max(spanCount, unlinkedDays.length);
  const coreEntries: ChronologicalTimelineEntry[] = [];
  let nextUnlinked = 0;

  for (let i = 0; i < coreSpan; i += 1) {
    const dayIso = addDaysIso(startIso, i);
    const dayObj = byDate.get(dayIso) || unlinkedDays[nextUnlinked++];
    const matchedStop = findMatchedStop(orderedStops, dayIso, dayObj);
    const rawPlace =
      dayObj?.destination || dayObj?.location || matchedStop?.city || matchedStop?.name;

    coreEntries.push({
      key: dayIso,
      date: dayIso,
      day: dayObj,
      stop: matchedStop,
      dayNumber: i + 1,
      scope: dayIso > endWindowIso ? 'post_trip' : 'trip',
      destination: isRealPlaceName(rawPlace, tripTitle) ? String(rawPlace).trim() : '',
      isPlanned: hasDayContent(dayObj, bookings),
    });
  }

  const extraEntries: ChronologicalTimelineEntry[] = [];
  for (const [iso, dayObj] of byDate.entries()) {
    if (coreEntries.some((entry) => entry.key === iso)) continue;
    const matchedStop = findMatchedStop(orderedStops, iso, dayObj);
    const rawPlace =
      dayObj.destination || dayObj.location || matchedStop?.city || matchedStop?.name;
    const scope: TimelineDayScope = iso < startIso ? 'pre_trip' : 'post_trip';

    extraEntries.push({
      key: iso,
      date: iso,
      day: dayObj,
      stop: matchedStop,
      dayNumber: 0,
      scope,
      destination: isRealPlaceName(rawPlace, tripTitle) ? String(rawPlace).trim() : '',
      isPlanned: hasDayContent(dayObj, bookings),
    });
  }

  const combined = [...coreEntries, ...extraEntries].sort((a, b) =>
    a.date.localeCompare(b.date),
  );

  // Number core trip days sequentially starting from 1; outside days keep 0 (Pre-trip / Post-trip).
  let tripDayCounter = 0;
  for (const entry of combined) {
    if (entry.scope === 'trip') {
      tripDayCounter += 1;
      entry.dayNumber = tripDayCounter;
    } else {
      entry.dayNumber = 0;
    }
  }

  const tripEntries = combined.filter((e) => e.scope === 'trip');
  const outsideEntries = combined.filter((e) => e.scope !== 'trip');

  return {
    entries: combined,
    tripDaysTotal: tripEntries.length,
    tripDaysPlanned: tripEntries.filter((e) => e.isPlanned).length,
    outsideDaysCount: outsideEntries.length,
    outsideDaysPlanned: outsideEntries.filter((e) => e.isPlanned).length,
  };
}

export interface PlannerBookingHighlight {
  kind: 'stay' | 'flight' | 'transport';
  state: 'ongoing' | 'upcoming';
  heading: string;
  badgeLabel: string;
  icon: 'hotel' | 'plane' | 'car';
  title: string;
  primaryDateIso: string;
  secondaryDateIso?: string;
  time?: string;
}

/**
 * WAK-32: Avoids labeling a past check-in on an active/ongoing stay as an "Upcoming booking"
 * and excludes completed historical bookings.
 */
export function selectPlannerBookingHighlight(params: {
  accommodations: IAccommodationDetail[];
  flights: IFlightDetail[];
  transports: ITransportDetail[];
  selectedDayLinkedIds: Set<string>;
  selectedDayActivities?: IItineraryActivity[];
  todayIso?: string;
}): PlannerBookingHighlight | null {
  const todayIso = (params.todayIso || new Date().toISOString()).slice(0, 10);
  const selectedTitles = (params.selectedDayActivities ?? []).map((a) =>
    a.activity.toLowerCase(),
  );

  // 1. Check for any currently ongoing stay first (checkIn <= today <= checkOut)
  const ongoingStays = params.accommodations
    .filter((stay) => {
      if (stay.status === 'cancelled') return false;
      if (stay._id && params.selectedDayLinkedIds.has(stay._id)) return false;
      const hotel = (stay.hotelName || '').toLowerCase();
      if (hotel && selectedTitles.some((t) => t.includes(hotel))) return false;
      const checkInIso = (stay.checkIn || '').slice(0, 10);
      const checkOutIso = (stay.checkOut || '').slice(0, 10);
      if (!checkInIso) return false;
      return checkInIso <= todayIso && (!checkOutIso || checkOutIso >= todayIso);
    })
    .sort((a, b) => (a.checkOut || '').localeCompare(b.checkOut || ''));

  if (ongoingStays.length > 0) {
    const stay = ongoingStays[0];
    return {
      kind: 'stay',
      state: 'ongoing',
      heading: 'Current stay',
      badgeLabel: 'Ongoing stay',
      icon: 'hotel',
      title: stay.hotelName,
      primaryDateIso: (stay.checkIn || '').slice(0, 10),
      secondaryDateIso: stay.checkOut ? stay.checkOut.slice(0, 10) : undefined,
    };
  }

  // 2. Otherwise pick the earliest upcoming non-cancelled booking (date >= today)
  const candidates: Array<PlannerBookingHighlight & { sortKey: string }> = [];

  for (const stay of params.accommodations) {
    if (stay.status === 'cancelled') continue;
    if (stay._id && params.selectedDayLinkedIds.has(stay._id)) continue;
    const hotel = (stay.hotelName || '').toLowerCase();
    if (hotel && selectedTitles.some((t) => t.includes(hotel))) continue;
    const checkInIso = (stay.checkIn || '').slice(0, 10);
    if (!checkInIso || checkInIso < todayIso) continue;
    candidates.push({
      kind: 'stay',
      state: 'upcoming',
      heading: 'Upcoming booking',
      badgeLabel: 'Upcoming stay',
      icon: 'hotel',
      title: stay.hotelName,
      primaryDateIso: checkInIso,
      secondaryDateIso: stay.checkOut ? stay.checkOut.slice(0, 10) : undefined,
      sortKey: `${checkInIso}T00:00`,
    });
  }

  for (const flight of params.flights) {
    if (flight.status === 'cancelled') continue;
    if (flight._id && params.selectedDayLinkedIds.has(flight._id)) continue;
    const dateIso = (flight.date || '').slice(0, 10);
    if (!dateIso || dateIso < todayIso) continue;
    candidates.push({
      kind: 'flight',
      state: 'upcoming',
      heading: 'Upcoming flight',
      badgeLabel: 'Upcoming flight',
      icon: 'plane',
      title: `${flight.from} → ${flight.to}`,
      primaryDateIso: dateIso,
      time: flight.time || undefined,
      sortKey: `${dateIso}T${flight.time || '23:59'}`,
    });
  }

  for (const tr of params.transports) {
    if (tr.status === 'cancelled') continue;
    if (tr._id && params.selectedDayLinkedIds.has(tr._id)) continue;
    const dateIso = (tr.date || '').slice(0, 10);
    if (!dateIso || dateIso < todayIso) continue;
    candidates.push({
      kind: 'transport',
      state: 'upcoming',
      heading: 'Upcoming transit',
      badgeLabel: `Upcoming ${tr.type || 'transit'}`,
      icon: 'car',
      title: tr.from && tr.to ? `${tr.from} → ${tr.to}` : tr.operator || 'Transit',
      primaryDateIso: dateIso,
      time: tr.time || undefined,
      sortKey: `${dateIso}T${tr.time || '23:59'}`,
    });
  }

  candidates.sort((a, b) => a.sortKey.localeCompare(b.sortKey));
  if (candidates.length === 0) return null;
  const best = { ...candidates[0] };
  delete (best as Partial<typeof candidates[0]>).sortKey;
  return best;
}
