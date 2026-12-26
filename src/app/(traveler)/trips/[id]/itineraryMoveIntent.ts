import type { IItineraryActivity, IItineraryDay } from '@/types/travelPlan.types';

export function itineraryMoveIntent(
  source: IItineraryDay | undefined,
  activity: IItineraryActivity,
  target: IItineraryDay | undefined,
  expectedVersion: number | undefined,
) {
  const dayId = source?.id ?? source?._id;
  const activityId = activity.id ?? activity._id;
  const targetDayId = target?.id ?? target?._id;
  if (!dayId || !activityId || !targetDayId || dayId === targetDayId ||
      activity.linkedBookingType || activity.linkedBookingId ||
      typeof expectedVersion !== 'number' || !Number.isSafeInteger(expectedVersion) || expectedVersion < 1) return null;
  if (!source?.activities?.some(item => (item.id ?? item._id) === activityId)) return null;
  return {dayId, activityId, targetDayId, expectedVersion};
}
