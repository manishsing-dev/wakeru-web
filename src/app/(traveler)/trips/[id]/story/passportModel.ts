import type { ITrip } from '../../../../../types/trip.types.ts';

export type PassportPreset = 'explorer' | 'christmas';

export function resolvePassportPreset(eligible: boolean, presetKey?: string): PassportPreset {
  return eligible && presetKey === 'christmas' ? 'christmas' : 'explorer';
}

export function getPassportTrip(tripId: string, trip: ITrip | null | undefined) {
  if (!trip || (trip._id ?? trip.id) !== tripId) return null;
  return {
    title: trip.title || trip.name || 'Your trip',
    destination: trip.destination || trip.country || '',
    startDate: trip.startDate,
    endDate: trip.endDate,
    completed: trip.status === 'completed',
    stops: (trip.stops ?? [])
      .map((stop, index) => ({ name: stop.name || stop.city || '', order: stop.order ?? index, index }))
      .filter(stop => stop.name.trim().length > 0)
      .sort((a, b) => a.order - b.order || a.index - b.index)
      .map(({ name }) => name),
  };
}

export function passportPageAfter(page: number, delta: number, count: number): number {
  return Math.max(0, Math.min(Math.max(0, count - 1), page + delta));
}
