import type { ITrip } from '../../../../../types/trip.types.ts';

export type PassportPreset = 'explorer' | 'christmas';
export const passportTitles = ['Cover', 'Arrival', 'Journey', 'Numbers', 'Postcard', 'Back cover'] as const;

export function resolvePassportPreset(eligible: boolean, presetKey?: string): PassportPreset {
  return eligible && presetKey === 'christmas' ? 'christmas' : 'explorer';
}

function clean(value: unknown): string { return typeof value === 'string' ? value.trim() : ''; }
function civilDate(value: unknown): string | undefined {
  const input = clean(value);
  if (!/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))?$/.test(input)) return undefined;
  const date = input.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return undefined;
  const time = Date.parse(date + 'T00:00:00Z');
  return Number.isFinite(time) && new Date(time).toISOString().startsWith(date + 'T') ? date : undefined;
}

export function getPassportTrip(tripId: string, trip: ITrip | null | undefined) {
  if (!trip || (trip._id ?? trip.id) !== tripId || (trip._id && trip.id && trip._id !== trip.id)) return null;
  const startDate = civilDate(trip.startDate);
  const endDate = civilDate(trip.endDate);
  const plannedDays = startDate && endDate && endDate >= startDate
    ? Math.round((Date.parse(endDate) - Date.parse(startDate)) / 86400000) + 1 : undefined;
  const stops = (Array.isArray(trip.stops) ? trip.stops : [])
    .filter(Boolean)
    .map((stop, index) => ({ name: clean(stop.name) || clean(stop.city), order: Number.isFinite(stop.order) ? Number(stop.order) : index, index }))
    .filter(stop => stop.name && stop.name.toLowerCase() !== 'general')
    .sort((a, b) => a.order - b.order || a.index - b.index)
    .map(({ name }) => name);
  return {
    title: clean(trip.title) || clean(trip.name) || 'Your trip',
    destination: clean(trip.destination) || clean(trip.country),
    startDate, endDate, plannedDays,
    recordedStopCount: Array.isArray(trip.stops) ? stops.length : undefined,
    completed: trip.status === 'completed',
    stops,
  };
}

export function passportPageAfter(page: number, delta: number, count: number): number {
  return Math.max(0, Math.min(Math.max(0, count - 1), page + delta));
}

export interface PassportTurnPosition {
  page: number;
  direction: 1 | -1;
  fromPage: number | null;
  serial: number;
}

/** A bounded turn updates the actual page once; decorative motion never owns data or navigation. */
export function movePassportPosition(previous: PassportTurnPosition, target: number): PassportTurnPosition {
  if (!Number.isSafeInteger(target)) return previous;
  const page = Math.max(0, Math.min(passportTitles.length - 1, target));
  if (page === previous.page) return previous;
  return { page, direction: page > previous.page ? 1 : -1, fromPage: previous.page, serial: previous.serial + 1 };
}

export function passportSwipeDirection(dx: number, dy: number): -1 | 0 | 1 {
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || Math.abs(dx) < 54 || Math.abs(dx) < Math.abs(dy) * 1.6) return 0;
  return dx < 0 ? 1 : -1;
}

export function getAuthorizedPassportTrip(tripId: string, userId: string, trip: ITrip | null | undefined) {
  if (!userId || userId === 'anon' || !trip || !Array.isArray(trip.members)) return null;
  const matches = trip.members.filter(member => member && member.userId === userId);
  if (matches.length !== 1 || matches[0].isActive !== true) return null;
  return getPassportTrip(tripId, trip);
}

export interface ClassicStorySlide {
  id: string;
  title: string;
  content: string;
}
function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

export function getClassicStorySlides(value: unknown, fallbackTitle: string): ClassicStorySlide[] {
  const story = record(value);
  if (!story) return [];
  const duration = clean(story.duration);
  const slides: ClassicStorySlide[] = [{ id: 'intro', title: clean(story.title) || fallbackTitle, content: duration ? 'Duration: ' + duration : 'A recap from your trip record.' }];
  const stats = record(story.stats);
  if (stats) {
    const parts: string[] = [];
    for (const [key, label] of [['totalExpenses', 'Expenses'], ['citiesVisited', 'Cities'], ['distanceTraveled', 'Distance (km)']] as const) {
      const number = stats[key];
      if (typeof number === 'number' && Number.isFinite(number) && number >= 0) parts.push(label + ': ' + number);
    }
    const currency = clean(stats.baseCurrency) || clean(story.baseCurrency) || clean(story.currency);
    if (typeof stats.totalSpent === 'number' && Number.isFinite(stats.totalSpent) && /^[A-Z]{3}$/.test(currency)) {
      parts.unshift('Reported spending: ' + currency + ' ' + stats.totalSpent);
    }
    if (parts.length) slides.push({id:'stats',title:'By the Numbers',content:parts.join(' · ')});
  }
  if (Array.isArray(story.memberHighlights)) {
    story.memberHighlights.forEach((value, index) => {
      const item = record(value);
      if (!item) return;
      const name = clean(item.displayName);
      const text = [clean(item.role), clean(item.funFact), clean(item.favoriteCategory) ? 'Favorite: ' + clean(item.favoriteCategory) : ''].filter(Boolean).join(' · ');
      if (name || text) slides.push({id:'member-' + index,title:name || 'Trip member',content:text});
    });
  }
  if (Array.isArray(story.playlist)) {
    const tracks = story.playlist.map(record).filter((item): item is Record<string, unknown> => Boolean(item))
      .map(item => [clean(item.song), clean(item.artist)].filter(Boolean).join(' – ')).filter(Boolean);
    if (tracks.length) slides.push({id:'playlist',title:'Trip Soundtrack',content:tracks.join(' · ')});
  }
  // No remote image URLs, private attachments or unchecked document data enter
  // the presentation model. Existing photos need a separately authorized media path.
  return slides;
}
