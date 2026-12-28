'use client';

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  useAddItineraryDay,
  useDeleteItineraryDay,
  useGenerateItinerary,
  useMoveItineraryActivity,
  useUpdateItineraryDay,
} from '@/hooks/useTravelPlan';
import { formatCurrency } from '@/lib/formatters';
import { itineraryEditBlock, type ItineraryEditReview } from './itineraryEditReview';
import { getActiveQueryScope, getActiveQueryScopeRevision } from '@/lib/queryScope';
import { itineraryMoveIntent } from './itineraryMoveIntent';
import { bookingEditTarget, isBookingLinkConflict, isBookingOwnedActivity, withLinkedActivityNotes, type BookingEditTarget } from './bookingScheduleOwnership';
import { showConfirmDialog } from '@/stores/dialog.store';
import { showToast } from '@/stores/toast.store';
import type {
  IAccommodationDetail,
  IFlightDetail,
  IItineraryActivity,
  IItineraryDay,
  ITransportDetail,
} from '@/types/travelPlan.types';
import type { IStop } from '@/types/trip.types';
import { formatPlannerStopOptions, getStopDisplayLabel, isPlaceholderStop } from './tripDestinationUtils';
import {
  buildChronologicalTimelineEntries,
  linkedActivityIsCancelled,
  initialTripDate,
  timelineLabel,
  type ChronologicalTimelineEntry,
} from './travelPlanTimelineUtils';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { GlassCard } from '@/design-system/components/GlassCard';
import { Input } from '@/design-system/components/Input';
import { Modal } from '@/design-system/components/Modal';

export type TimelineEntry = ChronologicalTimelineEntry;

interface IndexedActivity {
  item: IItineraryActivity;
  originalIndex: number;
  sortMinutes: number;
  hasExplicitTime: boolean;
}

interface TripItineraryTimelineProps {
  tripId: string;
  tripTitle?: string;
  tripStartDate: string;
  tripEndDate?: string;
  stops: IStop[];
  days: IItineraryDay[];
  planVersion?: number;
  itineraryRevisionProtocol?: string;
  flights?: IFlightDetail[];
  accommodations?: IAccommodationDetail[];
  transportDetails: ITransportDetail[];
  baseCurrency: string;
  canEdit?: boolean;
  selectedDateKey?: string;
  onSelectDateKey?: (dateKey: string) => void;
  externalAddTrigger?: number;
  onOpenBookingEditor?: (target: BookingEditTarget) => void;
  onRefreshPlan?: () => void;
}

type ModalMode =
  | { type: 'day' }
  | { type: 'edit-day'; entry: TimelineEntry }
  | { type: 'activity'; entry: TimelineEntry }
  | {
      type: 'edit-activity';
      entry: TimelineEntry;
      activityIndex: number;
      activity: IItineraryActivity;
    };

type ActivityCategory = NonNullable<IItineraryActivity['category']>;

const ACTIVITY_CATEGORIES: Array<{ value: ActivityCategory; label: string }> = [
  { value: 'activity', label: 'Activity' },
  { value: 'sightseeing', label: 'Sightseeing' },
  { value: 'food', label: 'Dining / Food' },
  { value: 'stay', label: 'Stay / Check-in' },
  { value: 'transit', label: 'Transit' },
  { value: 'shopping', label: 'Shopping' },
];

const TOKEN_SELECT_STYLE: React.CSSProperties = {
  minHeight: 'var(--token-semantic-sizes-touch-target-min)',
  borderRadius: 'var(--token-semantic-radii-control)',
  borderColor: 'var(--token-component-colors-input-border)',
  backgroundColor: 'var(--token-component-colors-input-background)',
  color: 'var(--token-component-colors-input-text)',
  fontSize: 'var(--token-semantic-typography-body-size)',
  outlineColor: 'var(--token-component-colors-input-focus)',
};

const NUMERIC_STYLE: React.CSSProperties = {
  fontFamily: 'var(--token-semantic-typography-numeric-family)',
  fontVariantNumeric: 'var(--token-semantic-typography-currency-variant)',
};

function formatDayPillParts(isoDate: string): { dayNum: string; weekday: string; full: string } {
  const d = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) {
    return { dayNum: '—', weekday: '', full: isoDate };
  }
  const dayNum = String(d.getUTCDate());
  const weekday = d.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
  const month = d.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
  return {
    dayNum,
    weekday,
    full: `${weekday}, ${dayNum} ${month}`,
  };
}

function getActivityIcon(category?: IItineraryActivity['category']): string {
  switch (category) {
    case 'food':
      return 'utensils';
    case 'stay':
      return 'hotel';
    case 'transit':
      return 'plane';
    case 'sightseeing':
      return 'camera';
    case 'shopping':
      return 'shopping-bag';
    default:
      return 'compass';
  }
}

function timeToMinutes(raw?: string): number {
  if (!raw) return Number.MAX_SAFE_INTEGER;
  const trimmed = raw.trim();
  if (!trimmed) return Number.MAX_SAFE_INTEGER;

  const amPmMatch = /^(\d{1,2}):(\d{2})\s*(am|pm)$/i.exec(trimmed);
  if (amPmMatch) {
    let h = Number(amPmMatch[1]);
    const m = Number(amPmMatch[2]);
    const period = amPmMatch[3].toUpperCase();
    if (period === 'PM' && h < 12) h += 12;
    if (period === 'AM' && h === 12) h = 0;
    return h * 60 + m;
  }

  const h24Match = /^(\d{1,2}):(\d{2})/.exec(trimmed);
  if (h24Match) {
    const h = Number(h24Match[1]);
    const m = Number(h24Match[2]);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      return h * 60 + m;
    }
  }

  const lower = trimmed.toLowerCase();
  if (lower.includes('morning')) return 9 * 60;
  if (lower.includes('afternoon')) return 14 * 60;
  if (lower.includes('sunset')) return 18 * 60;
  if (lower.includes('evening')) return 19 * 60 + 30;
  if (lower.includes('night')) return 21 * 60;

  return Number.MAX_SAFE_INTEGER - 1;
}

function toTimeInputValue(raw?: string): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  const h24Match = /^(\d{1,2}):(\d{2})$/.exec(trimmed);
  if (h24Match) {
    return `${h24Match[1].padStart(2, '0')}:${h24Match[2]}`;
  }
  const amPmMatch = /^(\d{1,2}):(\d{2})\s*(am|pm)$/i.exec(trimmed);
  if (amPmMatch) {
    let h = Number(amPmMatch[1]);
    const m = amPmMatch[2];
    const period = amPmMatch[3].toUpperCase();
    if (period === 'PM' && h < 12) h += 12;
    if (period === 'AM' && h === 12) h = 0;
    return `${String(h).padStart(2, '0')}:${m}`;
  }
  return '';
}

function formatTime24OrDisplay(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const h24 = /^(\d{1,2}):(\d{2})$/.exec(trimmed);
  if (h24) return `${h24[1].padStart(2, '0')}:${h24[2]}`;
  return trimmed;
}

function sortActivitiesChronologically(list: IItineraryActivity[]): IItineraryActivity[] {
  return [...list].sort((a, b) => timeToMinutes(a.time) - timeToMinutes(b.time));
}

function getEntryActivities(entry: TimelineEntry): IItineraryActivity[] {
  const activities = entry.day?.activities ?? [];
  if (activities.length) return activities;

  const legacyActivities: IItineraryActivity[] = [];
  if (entry.day?.morningActivity) {
    legacyActivities.push({ time: 'Morning', activity: entry.day.morningActivity, category: 'activity' });
  }
  if (entry.day?.afternoonActivity) {
    legacyActivities.push({ time: 'Afternoon', activity: entry.day.afternoonActivity, category: 'activity' });
  }
  if (entry.day?.sunsetActivity) {
    legacyActivities.push({ time: 'Sunset', activity: entry.day.sunsetActivity, category: 'sightseeing' });
  }
  if (entry.day?.eveningActivity) {
    legacyActivities.push({ time: 'Evening', activity: entry.day.eveningActivity, category: 'food' });
  }

  return legacyActivities;
}

export function TripItineraryTimeline({
  tripId,
  tripTitle,
  tripStartDate,
  tripEndDate,
  stops,
  days,
  planVersion,
  itineraryRevisionProtocol,
  flights = [],
  accommodations = [],
  transportDetails,
  baseCurrency,
  canEdit = false,
  selectedDateKey: controlledDateKey,
  onSelectDateKey,
  externalAddTrigger = 0,
  onOpenBookingEditor,
  onRefreshPlan,
}: TripItineraryTimelineProps) {
  const router = useRouter();
  const carouselRef = useRef<HTMLDivElement>(null);
  const lastExternalTriggerRef = useRef(externalAddTrigger);

  const addDayMutation = useAddItineraryDay(tripId);
  const updateDayMutation = useUpdateItineraryDay(tripId);
  const deleteDayMutation = useDeleteItineraryDay(tripId);
  const generateMutation = useGenerateItinerary(tripId);
  const moveActivityMutation = useMoveItineraryActivity(tripId);
  const moveReceipts = useRef(new Map<string, string>());
  const movingRef = useRef(false);

  const [modalMode, setModalMode] = useState<ModalMode | null>(null);
  const [entryReview, setEntryReview] = useState<ItineraryEditReview | null>(null);
  const [entrySaveError, setEntrySaveError] = useState('');
  const [dayMenuOpen, setDayMenuOpen] = useState(false);
  const [autoPlanReview, setAutoPlanReview] = useState<ItineraryEditReview | null>(null);
  const [moveModal, setMoveModal] = useState<{
    sourceEntry: TimelineEntry;
    activityIndex: number;
    activity: IItineraryActivity;
    version?: number;
    review: ItineraryEditReview;
  } | null>(null);
  const { userId: accountId, region } = getActiveQueryScope();
  const scopeRevision = getActiveQueryScopeRevision();
  const currentReview = useMemo<ItineraryEditReview>(() => ({
    tripId, version: planVersion, canEdit, protocol: itineraryRevisionProtocol, accountId, region, scopeRevision,
  }), [tripId, planVersion, canEdit, itineraryRevisionProtocol, accountId, region, scopeRevision]);
  // Confirm dialogs can outlive the render that opened them. Read the latest committed scope.
  const latestReview = useRef(currentReview);
  useLayoutEffect(() => { latestReview.current = currentReview; }, [currentReview]);
  const entryReviewBlock = itineraryEditBlock(entryReview, currentReview);
  const moveReviewBlock = itineraryEditBlock(moveModal?.review ?? null, currentReview);
  const autoPlanReviewBlock = itineraryEditBlock(autoPlanReview, currentReview);
  const verifyReviewedEdit = (review: ItineraryEditReview | null) => {
    const scope = getActiveQueryScope();
    const problem = itineraryEditBlock(review, {
      ...latestReview.current, accountId: scope.userId, region: scope.region, scopeRevision: getActiveQueryScopeRevision(),
    });
    if (problem) showToast.warning('Itinerary edit unavailable', problem);
    return !problem;
  };

  const [moveTargetDate, setMoveTargetDate] = useState('');
  const [linkedStayDetail, setLinkedStayDetail] = useState<IAccommodationDetail | null>(null);

  const [selectedStopId, setSelectedStopId] = useState('');
  const [date, setDate] = useState(tripStartDate.slice(0, 10));
  const [destination, setDestination] = useState('');
  const [theme, setTheme] = useState('');
  const [activityName, setActivityName] = useState('');
  const [activityTime, setActivityTime] = useState('');
  const [activityLocation, setActivityLocation] = useState('');
  const [activityNotes, setActivityNotes] = useState('');
  const [activityCategory, setActivityCategory] = useState<ActivityCategory>('activity');

  const orderedStops = useMemo(
    () =>
      [...stops].sort(
        (a, b) => (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER),
      ),
    [stops],
  );

  // Build strictly chronological trip date strip separating pre-/post-trip logistics (WAK-31)
  const {
    entries,
    tripDaysTotal,
    tripDaysPlanned,
    outsideDaysCount,
  } = useMemo(
    () =>
      buildChronologicalTimelineEntries({
        tripStartDate,
        tripEndDate,
        days,
        orderedStops,
        tripTitle,
        bookings: { flights, accommodations, transports: transportDetails },
      }),
    [tripStartDate, tripEndDate, days, orderedStops, tripTitle, flights, accommodations, transportDetails],
  );

  // Default to today during an active trip, else Day 1
  const defaultDateKey = useMemo(() => {
    const todayIso = new Date().toISOString().slice(0, 10);
    return initialTripDate(tripStartDate, tripEndDate, todayIso);
  }, [tripStartDate, tripEndDate]);

  const [internalSelectedKey, setInternalSelectedKey] = useState<string>(defaultDateKey);
  const selectedKey = controlledDateKey || internalSelectedKey || defaultDateKey;
  const setSelectedKey = (key: string) => {
    setInternalSelectedKey(key);
    onSelectDateKey?.(key);
  };

  const activeIndex = useMemo(() => {
    const found = entries.findIndex((e) => e.key === selectedKey);
    return found >= 0 ? found : 0;
  }, [entries, selectedKey]);

  const activeEntry = entries[activeIndex] ?? entries[0];
  const nextEntry = activeIndex < entries.length - 1 ? entries[activeIndex + 1] : null;

  const isSaving = addDayMutation.isPending || updateDayMutation.isPending || moveActivityMutation.isPending;

  const indexedActivities = useMemo<IndexedActivity[]>(() => {
    if (!activeEntry) return [];
    return getEntryActivities(activeEntry)
      .map((item, originalIndex) => {
        const hasExplicitTime = Boolean(item.time && item.time.trim());
        return {
          item,
          originalIndex,
          sortMinutes: timeToMinutes(item.time),
          hasExplicitTime,
        };
      })
      .sort((a, b) => a.sortMinutes - b.sortMinutes);
  }, [activeEntry]);

  const timedActivities = indexedActivities.filter((a) => a.hasExplicitTime);
  const anytimeActivities = indexedActivities.filter((a) => !a.hasExplicitTime);

  const matchStayForActivity = (act: IItineraryActivity): IAccommodationDetail | undefined => {
    if (act.linkedBookingId) {
      const byId = accommodations.find((s) => s._id === act.linkedBookingId);
      if (byId) return byId;
    }
    if (act.category === 'stay') {
      const actLower = act.activity.toLowerCase();
      return accommodations.find(
        (s) =>
          actLower.includes(s.hotelName.toLowerCase()) ||
          s.hotelName.toLowerCase().includes(actLower),
      );
    }
    return undefined;
  };

  const openAddActivity = (entry: TimelineEntry) => {
    if (!verifyReviewedEdit(currentReview)) return;
    setEntryReview(currentReview);
    setSelectedStopId(entry.stop?._id || entry.stop?.id || orderedStops[0]?._id || orderedStops[0]?.id || '');
    setDate(entry.date);
    setDestination(entry.destination || '');
    setTheme(entry.day?.theme || '');
    setActivityName('');
    setActivityTime('');
    setActivityLocation('');
    setActivityNotes('');
    setActivityCategory('activity');
    setEntrySaveError('');
    setModalMode({ type: 'activity', entry });
  };

  // Triggered by the primary "+ Add activity" button in Planner header or mobile bar
  useEffect(() => {
    if (externalAddTrigger > lastExternalTriggerRef.current && activeEntry) {
      lastExternalTriggerRef.current = externalAddTrigger;
      // The parent increments this trigger only for an explicit user action. Consume it once.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (canEdit) openAddActivity(activeEntry);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalAddTrigger]);

  const openEditActivity = (
    entry: TimelineEntry,
    activityIndex: number,
    activity: IItineraryActivity,
  ) => {
    if (!verifyReviewedEdit(currentReview)) return;
    setEntryReview(currentReview);
    setSelectedStopId(entry.stop?._id || entry.stop?.id || '');
    setDate(entry.date);
    setDestination(entry.destination || '');
    setTheme(entry.day?.theme || '');
    setActivityName(activity.activity || '');
    setActivityTime(toTimeInputValue(activity.time) || activity.time || '');
    setActivityLocation(activity.location || '');
    setActivityNotes(activity.notes || '');
    setActivityCategory(activity.category || 'activity');
    setEntrySaveError('');
    setModalMode({ type: 'edit-activity', entry, activityIndex, activity });
  };

  const openEditDay = (entry: TimelineEntry) => {
    if (!verifyReviewedEdit(currentReview)) return;
    setEntryReview(currentReview);
    setSelectedStopId(entry.stop?._id || entry.stop?.id || '');
    setDate(entry.date);
    setDestination(entry.destination || '');
    setTheme(entry.day?.theme || '');
    setDayMenuOpen(false);
    setEntrySaveError('');
    setModalMode({ type: 'edit-day', entry });
  };

  const handleDeleteActivity = (entry: TimelineEntry, activityIndex: number, label: string) => {
    if (!verifyReviewedEdit(currentReview)) return;
    const dayId = entry.day?._id;
    if (!dayId) return;
    if (getEntryActivities(entry)[activityIndex] && isBookingOwnedActivity(getEntryActivities(entry)[activityIndex])) {
      showToast.info('Linked booking', 'Manage this activity from its booking.');
      return;
    }
    showConfirmDialog({
      title: 'Remove activity',
      message: `Remove "${label}" from ${timelineLabel(entry)}?`,
      confirmLabel: 'Remove',
      destructive: true,
      onConfirm: () => {
        if (!verifyReviewedEdit(currentReview)) return;
        const currentActivities = getEntryActivities(entry);
        const updated = currentActivities.filter((_, i) => i !== activityIndex);
        void updateDayMutation
          .mutateAsync({
            dayId,
            data: { expectedVersion: currentReview.version!, activities: sortActivitiesChronologically(updated) },
          })
          .then(() => showToast.success('Activity removed', `Updated ${timelineLabel(entry)}.`))
          .catch((error) => showToast.fromError(error, 'Could not remove activity'));
      },
    });
  };

  const handleDeleteDay = (entry: TimelineEntry) => {
    if (!verifyReviewedEdit(currentReview)) return;
    const dayId = entry.day?._id;
    setDayMenuOpen(false);
    if (!dayId) return;
    if (getEntryActivities(entry).some(isBookingOwnedActivity)) {
      showToast.info('Linked booking', 'This day contains booking-owned activities and cannot be cleared.');
      return;
    }
    showConfirmDialog({
      title: 'Clear itinerary day',
      message: `Clear planned activities on ${timelineLabel(entry)}?`,
      confirmLabel: 'Clear Day',
      destructive: true,
      onConfirm: () => {
        if (!verifyReviewedEdit(currentReview)) return;
        void deleteDayMutation
          .mutateAsync({ dayId, expectedVersion: currentReview.version! })
          .then(() => showToast.success('Day cleared', 'Itinerary updated.'))
          .catch((error) => showToast.fromError(error, 'Could not clear day'));
      },
    });
  };

  const handleConfirmAutoPlan = async () => {
    if (!verifyReviewedEdit(autoPlanReview)) return;
    try {
      await generateMutation.mutateAsync(autoPlanReview!.version!);
      setAutoPlanReview(null);
      showToast.success('Itinerary drafted', 'Generated schedule from your stops.');
    } catch (error) {
      showToast.fromError(error, 'Could not generate itinerary');
    }
  };

  const handleMoveActivity = async () => {
    if (!moveModal || !moveTargetDate || movingRef.current || !verifyReviewedEdit(moveModal.review)) return;
    const { sourceEntry, activity, version } = moveModal;
    const targetEntry = entries.find(e => e.date === moveTargetDate);
    const currentSource = entries.find(e => e.date === sourceEntry.date);
    if (version !== planVersion) {
      showToast.warning('Itinerary changed', 'Close this dialog and reopen the activity on the refreshed itinerary.');
      return;
    }
    const intent = itineraryMoveIntent(currentSource?.day, activity, targetEntry?.day, version);
    if (!intent) {
      showToast.warning('Move unavailable', 'Choose a saved destination day for an unlinked, saved activity. Refresh before retrying.');
      return;
    }
    const fingerprint = JSON.stringify([tripId, intent.dayId, intent.activityId, intent.targetDayId, intent.expectedVersion]);
    if (!moveReceipts.current.has(fingerprint)) {
      if (!globalThis.crypto?.randomUUID) {
        showToast.warning('Secure move unavailable', 'Use HTTPS or localhost for a safe request.');
        return;
      }
      moveReceipts.current.set(fingerprint, globalThis.crypto.randomUUID());
    }
    movingRef.current = true;
    try {
      await moveActivityMutation.mutateAsync({
        ...intent,
        idempotencyKey: moveReceipts.current.get(fingerprint)!,
      });
      setMoveModal(null);
      if (targetEntry) setSelectedKey(targetEntry.key);
      showToast.success('Activity moved', 'The server confirmed the move.');
    } catch {
      showToast.warning('Move not confirmed', 'Review the refreshed itinerary before retrying. No local activity was removed.');
    } finally {
      movingRef.current = false;
    }
  };

  const activeStop = orderedStops.find((s) => (s._id || s.id) === selectedStopId);

  const handleSave = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!modalMode || !verifyReviewedEdit(entryReview)) return;
    const expectedVersion = entryReview!.version!;
    setEntrySaveError('');
    const linkedActivity = modalMode?.type === 'edit-activity' && isBookingOwnedActivity(modalMode.activity)
      ? modalMode.activity : null;
    const activity: IItineraryActivity | undefined = linkedActivity
      ? withLinkedActivityNotes(linkedActivity, activityNotes)
      : activityName.trim()
      ? {
          time: activityTime.trim(),
          activity: activityName.trim(),
          category: activityCategory,
          ...(activityLocation.trim() ? { location: activityLocation.trim() } : {}),
          ...(activityNotes.trim() ? { notes: activityNotes.trim() } : {}),
        }
      : undefined;

    try {
      if (modalMode?.type === 'edit-day') {
        const realActiveStop =
          activeStop && !isPlaceholderStop(activeStop, tripTitle) ? activeStop : undefined;
        const destValue =
          realActiveStop?.city ||
          realActiveStop?.name ||
          destination.trim() ||
          modalMode.entry.destination;
        const nextStopId = realActiveStop?._id || realActiveStop?.id;
        if (modalMode.entry.day?._id) {
          await updateDayMutation.mutateAsync({
            dayId: modalMode.entry.day._id,
            data: {
              expectedVersion,
              ...(!getEntryActivities(modalMode.entry).some(isBookingOwnedActivity) ? { date: date || modalMode.entry.date } : {}),
              destination: destValue || '',
              ...(nextStopId ? { stopId: nextStopId } : { stopId: selectedStopId || null }),
              theme: theme.trim(),
            },
          });
        } else {
          await addDayMutation.mutateAsync({
            expectedVersion,
            dayNumber: modalMode.entry.dayNumber,
            date: date || modalMode.entry.date,
            destination: destValue || '',
            ...(nextStopId ? { stopId: nextStopId } : selectedStopId ? { stopId: selectedStopId } : {}),
            ...(theme.trim() ? { theme: theme.trim() } : {}),
            activities: [],
          });
        }
      } else if (modalMode?.type === 'edit-activity' && modalMode.entry.day?._id && activity) {
        const currentActivities = getEntryActivities(modalMode.entry);
        const updated = currentActivities.map((existing, idx) =>
          idx === modalMode.activityIndex ? { ...existing, ...activity } : existing,
        );
        await updateDayMutation.mutateAsync({
          dayId: modalMode.entry.day._id,
          data: { expectedVersion, activities: sortActivitiesChronologically(updated) },
        });
      } else if (modalMode?.type === 'activity' && modalMode.entry.day?._id) {
        const existingActivities = getEntryActivities(modalMode.entry);
        const nextActivities = activity
          ? sortActivitiesChronologically([...existingActivities, activity])
          : existingActivities;
        await updateDayMutation.mutateAsync({
          dayId: modalMode.entry.day._id,
          data: { expectedVersion, activities: nextActivities },
        });
      } else {
        const targetEntry = modalMode?.type === 'activity' ? modalMode.entry : activeEntry;
        const stop = activeStop || targetEntry?.stop;
        const dayDate = date || targetEntry?.date || tripStartDate.slice(0, 10);
        const dayDestination =
          stop?.city || stop?.name || destination.trim() || targetEntry?.destination || '';

        await addDayMutation.mutateAsync({
          expectedVersion,
          dayNumber: targetEntry?.dayNumber || 1,
          date: dayDate,
          destination: dayDestination,
          ...(stop?._id || stop?.id ? { stopId: stop._id || stop.id } : {}),
          ...(theme.trim() ? { theme: theme.trim() } : {}),
          activities: activity ? [activity] : [],
        });
      }

      setModalMode(null);
      showToast.success('Saved', 'Your itinerary has been updated.');
    } catch (error) {
      if (isBookingLinkConflict(error)) setEntrySaveError(error instanceof Error ? error.message : 'The server could not save a booking-owned schedule change.');
      showToast.fromError(error, 'Could not save itinerary');
    }
  };

  const renderActivityRow = (indexed: IndexedActivity, isLastInGroup: boolean) => {
    const { item: activity, originalIndex } = indexed;
    const formattedTime = formatTime24OrDisplay(activity.time);
    const linkedStay = matchStayForActivity(activity);
    const isCancelledBooking = linkedActivityIsCancelled(activity, { flights, accommodations, transports: transportDetails });
    const isNonStayLinkedBooking =
      !linkedStay &&
      Boolean(activity.linkedBookingType && activity.linkedBookingId) &&
      activity.linkedBookingType !== 'stay';

    return (
      <div
        key={activity._id || `${activity.activity}-${originalIndex}`}
        className={`relative flex items-start gap-3 pb-4 last:pb-0 ${isCancelledBooking ? 'opacity-70' : ''}`}
      >
        {/* Emerald vertical spine */}
        {!isLastInGroup ? (
          <div
            aria-hidden="true"
            className="absolute left-[5px] top-4 bottom-0 w-[2px]"
            style={{ backgroundColor: 'color-mix(in oklab, var(--token-semantic-colors-interaction-primary-default) 28%, transparent)' }}
          />
        ) : null}

        {/* Node circle */}
        <span
          aria-hidden="true"
          className="relative z-10 mt-1.5 h-3 w-3 shrink-0 rounded-full border-2"
          style={{
            borderColor: formattedTime
              ? 'var(--token-semantic-colors-interaction-primary-default)'
              : 'var(--token-semantic-colors-border-strong)',
            backgroundColor: formattedTime
              ? 'var(--token-semantic-colors-interaction-primary-default)'
              : 'var(--token-semantic-colors-surface-raised)',
          }}
        />

        {/* Time badge */}
        <span
          className="mt-0.5 inline-flex min-w-[54px] shrink-0 items-center justify-center rounded-lg border px-2 py-1 text-[11px] font-bold tabular-nums"
          style={{
            ...NUMERIC_STYLE,
            borderColor: 'var(--token-semantic-colors-border-subtle)',
            backgroundColor: 'color-mix(in oklab, var(--token-semantic-colors-surface-sunken) 72%, transparent)',
            color: formattedTime
              ? 'var(--token-semantic-colors-text-primary)'
              : 'var(--token-semantic-colors-text-tertiary)',
          }}
        >
          {formattedTime || 'Anytime'}
        </span>

        {/* Activity card */}
        <div
          className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2.5 backdrop-blur-sm"
          style={{
            borderColor: 'var(--token-semantic-colors-border-subtle)',
            backgroundColor: 'color-mix(in oklab, var(--token-semantic-colors-surface-background) 60%, transparent)',
          }}
        >
          <div className="flex min-w-0 flex-1 items-start gap-2.5">
            <span
              className="grid h-8 w-8 shrink-0 place-items-center rounded-lg"
              style={{
                backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
                color: 'var(--token-semantic-colors-interaction-primary-default)',
              }}
            >
              <AppIcon name={getActivityIcon(activity.category)} size={15} />
            </span>

            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <p
                  className={`truncate text-sm font-bold ${isCancelledBooking ? 'line-through' : ''}`}
                  style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                >
                  {activity.activity}
                </p>
                {isCancelledBooking ? (
                  <Badge variant="danger" size="sm">
                    Cancelled
                  </Badge>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {linkedStay ? (
                  <button
                    type="button"
                    onClick={() => setLinkedStayDetail(linkedStay)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold transition-colors hover:opacity-80"
                    style={{
                      borderColor: 'var(--token-semantic-colors-border-default)',
                      backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                      color: 'var(--token-semantic-colors-text-primary)',
                    }}
                  >
                    <AppIcon name="link" size={11} />
                    <span>Linked stay</span>
                  </button>
                ) : isNonStayLinkedBooking ? (
                  <span
                    className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold"
                    style={{
                      borderColor: 'var(--token-semantic-colors-border-default)',
                      backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                      color: 'var(--token-semantic-colors-text-secondary)',
                    }}
                  >
                    <AppIcon name="link" size={11} />
                    <span>
                      {activity.linkedBookingType === 'flight' ? 'Linked flight' : 'Linked transit'}
                    </span>
                  </span>
                ) : null}

                {activity.location ? (
                  <span
                    className="truncate text-xs"
                    style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                  >
                    {activity.location}
                  </span>
                ) : activity.notes ? (
                  <span
                    className="truncate text-xs"
                    style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                  >
                    {activity.notes}
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {activity.cost ? (
              <span
                className="text-xs font-bold tabular-nums"
                style={{
                  ...NUMERIC_STYLE,
                  color: 'var(--token-semantic-colors-text-primary)',
                }}
              >
                {isCancelledBooking ? 'Recorded: ' : ''}{formatCurrency(activity.cost, activity.currency || baseCurrency)}
              </span>
            ) : null}

            {canEdit && activeEntry?.day?._id ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={isSaving || !entries.some(entry => itineraryMoveIntent(activeEntry.day, activity, entry.day, planVersion))}
                  onClick={() => {
                    setMoveTargetDate(
                      entries.find(entry => itineraryMoveIntent(activeEntry.day, activity, entry.day, planVersion))?.date || '',
                    );
                    setMoveModal({
                      sourceEntry: activeEntry,
                      activityIndex: originalIndex,
                      activity,
                      version: planVersion,
                      review: currentReview,
                    });
                  }}
                  aria-label={`Move ${activity.activity} to another day`}
                  title={activity.linkedBookingType || activity.linkedBookingId ? "Linked booking schedules must be managed from the booking" : "Move saved activity to a saved day"}
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-45"
                  style={{
                    borderColor: 'var(--token-semantic-colors-border-subtle)',
                    backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                    color: 'var(--token-semantic-colors-text-secondary)',
                  }}
                >
                  <AppIcon name="calendar" size={12} />
                </button>
                <button
                  type="button"
                  onClick={() => openEditActivity(activeEntry, originalIndex, activity)}
                  aria-label={`Edit ${activity.activity}`}
                  title={isBookingOwnedActivity(activity) ? "Edit notes or open booking" : "Edit activity"}
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border transition-colors hover:bg-surface-muted"
                  style={{
                    borderColor: 'var(--token-semantic-colors-border-subtle)',
                    backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                    color: 'var(--token-semantic-colors-text-secondary)',
                  }}
                >
                  <AppIcon name="pencil" size={12} />
                </button>
                <button
                  type="button"
                  disabled={updateDayMutation.isPending || isBookingOwnedActivity(activity)}
                  onClick={() =>
                    handleDeleteActivity(activeEntry, originalIndex, activity.activity)
                  }
                  aria-label={`Remove ${activity.activity}`}
                  title={isBookingOwnedActivity(activity) ? "Linked activities are managed from the booking" : "Remove activity"}
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border transition-colors hover:bg-surface-muted disabled:opacity-50"
                  style={{
                    borderColor: 'var(--token-semantic-colors-border-subtle)',
                    backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                    color: 'var(--token-semantic-colors-text-tertiary)',
                  }}
                >
                  <AppIcon name="trash-2" size={12} />
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    );
  };

  const editingLinkedActivity = modalMode?.type === 'edit-activity' && isBookingOwnedActivity(modalMode.activity) ? modalMode.activity : null;
  const linkedTarget = editingLinkedActivity ? bookingEditTarget(editingLinkedActivity) : null;
  const activePillParts = activeEntry ? formatDayPillParts(activeEntry.date) : { dayNum: '1', weekday: '', full: '' };
  const modalDayLabel = formatDayPillParts(
    modalMode?.type === 'activity' || modalMode?.type === 'edit-activity'
      ? modalMode.entry.date
      : date,
  ).full;

  return (
    <div className="space-y-4">
      {/* Horizontal Date Strip + Honest Planned Counter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          ref={carouselRef}
          role="tablist"
          aria-label="Trip days"
          className="flex min-w-0 flex-1 snap-x snap-mandatory gap-2 overflow-x-auto pb-1 scrollbar-none"
          style={{ overscrollBehaviorX: 'contain' }}
        >
          {entries.map((entry) => {
            const selected = activeEntry?.key === entry.key;
            const parts = formatDayPillParts(entry.date);
            const actCount = getEntryActivities(entry).filter(activity => !linkedActivityIsCancelled(activity, { flights, accommodations, transports: transportDetails })).length;

            return (
              <button
                key={entry.key}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setSelectedKey(entry.key)}
                className="flex min-w-[54px] shrink-0 snap-start cursor-pointer flex-col items-center justify-center rounded-xl border px-3 py-2 backdrop-blur-md transition-colors"
                style={{
                  borderColor: selected
                    ? 'var(--token-semantic-colors-interaction-primary-default)'
                    : 'var(--token-semantic-colors-border-subtle)',
                  backgroundColor: selected
                    ? 'var(--token-semantic-colors-interaction-primary-default)'
                    : 'color-mix(in oklab, var(--token-semantic-colors-surface-raised) 74%, transparent)',
                  color: selected
                    ? 'var(--token-semantic-colors-interaction-on-primary)'
                    : 'var(--token-semantic-colors-text-primary)',
                }}
              >
                <span className="text-sm font-extrabold leading-tight tabular-nums">
                  {parts.dayNum}
                </span>
                <span
                  className="text-[11px] font-medium leading-tight"
                  style={{
                    color: selected
                      ? 'var(--token-semantic-colors-interaction-on-primary)'
                      : 'var(--token-semantic-colors-text-secondary)',
                  }}
                >
                  {entry.scope === 'pre_trip'
                    ? 'Pre'
                    : entry.scope === 'post_trip'
                      ? 'Post'
                      : parts.weekday}
                </span>
                <span className="mt-1 flex h-1.5 items-center justify-center">
                  {actCount > 0 ? (
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      title={`${actCount} planned`}
                      style={{
                        backgroundColor: selected
                          ? 'var(--token-semantic-colors-interaction-on-primary)'
                          : 'var(--token-semantic-colors-interaction-primary-default)',
                      }}
                    />
                  ) : null}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span
            className="glass-panel-subtle rounded-full px-2.5 py-1 text-xs font-medium"
            style={{ color: 'var(--token-semantic-colors-text-primary)' }}
          >
            {tripDaysPlanned} of {tripDaysTotal} trip {tripDaysTotal === 1 ? 'day' : 'days'} planned
            {outsideDaysCount > 0 ? ` · +${outsideDaysCount} pre/post` : ''}
          </span>
          {canEdit && orderedStops.length > 0 ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setAutoPlanReview(currentReview)}
              leftIcon={<AppIcon name="sparkles" size={13} />}
            >
              Auto-plan
            </Button>
          ) : null}
        </div>
      </div>

      {itineraryEditBlock(currentReview, currentReview) ? (
        <p role="status" className="rounded-lg border p-3 text-sm">{itineraryEditBlock(currentReview, currentReview)}</p>
      ) : null}

      {/* Selected Day Card */}
      {activeEntry ? (
        <GlassCard
          variant="medium"
          padding="md"
          className="rounded-2xl sm:p-5"
          role="region"
          aria-label={
            activeEntry.scope === 'pre_trip'
              ? 'Pre-trip logistics timeline'
              : activeEntry.scope === 'post_trip'
                ? 'Post-trip logistics timeline'
                : `Day ${activeEntry.dayNumber} timeline`
          }
        >
          {/* Day Card Header */}
          <div className="relative flex items-start justify-between gap-3 border-b pb-3" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  className="text-base font-extrabold tracking-tight sm:text-lg"
                  style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                >
                  {activeEntry.scope === 'pre_trip'
                    ? `Pre-trip · ${activePillParts.full}`
                    : activeEntry.scope === 'post_trip'
                      ? `Post-trip · ${activePillParts.full}`
                      : `Day ${activeEntry.dayNumber} · ${activePillParts.full}`}
                </h2>
                {activeEntry.scope !== 'trip' ? (
                  <Badge
                    size="sm"
                    variant="neutral"
                    label={activeEntry.scope === 'pre_trip' ? 'Pre-trip logistics' : 'Post-trip logistics'}
                  />
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="inline-flex items-center gap-1 text-xs font-medium"
                  style={{
                    color: activeEntry.destination
                      ? 'var(--token-semantic-colors-text-secondary)'
                      : 'var(--token-semantic-colors-text-tertiary)',
                  }}
                >
                  <AppIcon name="map-pin" size={13} />
                  {(activeEntry.day?.stopId && formatPlannerStopOptions(orderedStops, tripTitle).find(stop => stop.id === activeEntry.day?.stopId)?.label) || activeEntry.destination || 'No destination yet'}
                </span>
                {canEdit && !activeEntry.destination ? (
                  <button
                    type="button"
                    onClick={() => router.push(`/trips/${tripId}/stops/add`)}
                    className="cursor-pointer text-xs font-semibold hover:underline"
                    style={{ color: 'var(--token-semantic-colors-interaction-primary-default)' }}
                  >
                    + Add stop
                  </button>
                ) : null}
              </div>
              {activeEntry.day?.theme ? (
                <p
                  className="text-xs italic"
                  style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                >
                  {activeEntry.day.theme}
                </p>
              ) : null}
            </div>

            {canEdit ? (
              <div className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => setDayMenuOpen((o) => !o)}
                  aria-label="Day options"
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border transition-colors hover:bg-surface-muted"
                  style={{
                    borderColor: 'var(--token-semantic-colors-border-subtle)',
                    color: 'var(--token-semantic-colors-text-secondary)',
                  }}
                >
                  <AppIcon name="more-horizontal" size={15} />
                </button>

                {dayMenuOpen ? (
                  <div
                    className="absolute right-0 top-10 z-20 w-48 space-y-1 rounded-xl border p-1.5 shadow-lg"
                    style={{
                      borderColor: 'var(--token-semantic-colors-border-default)',
                      backgroundColor: 'var(--token-semantic-colors-surface-raised)',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => openEditDay(activeEntry)}
                      className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium hover:bg-surface-muted"
                      style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                    >
                      <AppIcon name="pencil" size={13} />
                      Edit destination / focus
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDayMenuOpen(false);
                        router.push(`/trips/${tripId}/stops/add`);
                      }}
                      className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium hover:bg-surface-muted"
                      style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                    >
                      <AppIcon name="map-pin" size={13} />
                      Add stop
                    </button>
                    {activeEntry.day?._id ? (
                      <button
                        type="button"
                        onClick={() => handleDeleteDay(activeEntry)}
                        disabled={getEntryActivities(activeEntry).some(isBookingOwnedActivity)}
                        title={getEntryActivities(activeEntry).some(isBookingOwnedActivity) ? "This day contains a linked booking" : undefined}
                        className="flex w-full cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium hover:bg-surface-muted"
                        style={{ color: 'var(--token-semantic-colors-feedback-error-text)' }}
                      >
                        <AppIcon name="trash-2" size={13} />
                        {getEntryActivities(activeEntry).some(isBookingOwnedActivity) ? "Clear day (linked booking)" : "Clear day"}
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* Timed + Anytime Activities */}
          <div className="pt-4 space-y-4">
            {indexedActivities.length === 0 ? (
              <div
                className="rounded-xl border border-dashed px-4 py-6 text-center space-y-2"
                style={{ borderColor: 'var(--token-semantic-colors-border-default)' }}
              >
                <p
                  className="text-sm font-semibold"
                  style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                >
                  Nothing scheduled for {activePillParts.full}
                </p>
                <p
                  className="text-xs"
                  style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                >
                  {canEdit
                    ? 'Add activities, meals, or link a stay for this date.'
                    : 'No shared activities have been posted for this date yet.'}
                </p>
                {canEdit ? (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => openAddActivity(activeEntry)}
                    leftIcon={<AppIcon name="plus" size={14} />}
                  >
                    Add activity to {timelineLabel(activeEntry)}
                  </Button>
                ) : null}
              </div>
            ) : (
              <div className="max-h-[400px] space-y-4 overflow-y-auto pr-1">
                {timedActivities.length > 0 ? (
                  <div>
                    {timedActivities.map((act, idx) =>
                      renderActivityRow(
                        act,
                        idx === timedActivities.length - 1 && anytimeActivities.length === 0,
                      ),
                    )}
                  </div>
                ) : null}

                {anytimeActivities.length > 0 ? (
                  <div className="space-y-2">
                    {timedActivities.length > 0 ? (
                      <p
                        className="text-[11px] font-bold uppercase tracking-wider"
                        style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                      >
                        Anytime
                      </p>
                    ) : null}
                    <div>
                      {anytimeActivities.map((act, idx) =>
                        renderActivityRow(act, idx === anytimeActivities.length - 1),
                      )}
                    </div>
                  </div>
                ) : null}
              </div>
            )}

            {/* Day Card Footer: Inline Add + Next Day Navigation */}
            <div
              className="flex flex-wrap items-center justify-between gap-2 border-t pt-3"
              style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
            >
              {canEdit ? (
                <button
                  type="button"
                  onClick={() => openAddActivity(activeEntry)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-dashed px-3 py-1.5 text-xs font-semibold transition-colors hover:bg-surface-muted"
                  style={{
                    borderColor: 'var(--token-semantic-colors-border-default)',
                    color: 'var(--token-semantic-colors-text-primary)',
                  }}
                >
                  <AppIcon
                    name="plus"
                    size={13}
                    color="var(--token-semantic-colors-interaction-primary-default)"
                  />
                  <span>Add activity to {timelineLabel(activeEntry)}</span>
                </button>
              ) : (
                <span />
              )}

              {nextEntry ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setSelectedKey(nextEntry.key)}
                  rightIcon={<AppIcon name="arrow-right" size={14} />}
                >
                  Next day ({formatDayPillParts(nextEntry.date).dayNum} {formatDayPillParts(nextEntry.date).weekday})
                </Button>
              ) : null}
            </div>
          </div>
        </GlassCard>
      ) : null}

      {/* Add / Edit Day or Activity Modal */}
      <Modal
        isOpen={modalMode !== null}
        onClose={() => setModalMode(null)}
        title={
          modalMode?.type === 'edit-activity'
            ? `Edit activity · ${modalDayLabel}`
            : modalMode?.type === 'activity'
              ? `Add activity · ${modalDayLabel}`
              : modalMode?.type === 'edit-day'
                ? `Edit ${timelineLabel(modalMode.entry)} · ${modalDayLabel}`
                : 'Add itinerary day'
        }
        description="Build a clear shared schedule for everyone on the trip."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setModalMode(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              type="submit"
              form="itinerary-entry-form"
              disabled={Boolean(entryReviewBlock)}
              isLoading={isSaving}
            >
              Save
            </Button>
          </div>
        }
      >
        <form
          id="itinerary-entry-form"
          onSubmit={(event) => void handleSave(event)}
          className="space-y-4"
        >
          {entryReviewBlock ? <p role="alert" className="rounded-lg border p-3 text-sm">{entryReviewBlock} Your draft has not been saved.</p> : null}
          {entrySaveError ? (
            <div role="alert" className="rounded-lg border p-3 text-sm">
              <strong>Schedule change not saved.</strong> {entrySaveError} Your draft remains here. Review the current booking before trying again.
              {onRefreshPlan ? <Button type="button" size="sm" variant="outline" onClick={onRefreshPlan}>Refresh itinerary</Button> : null}
            </div>
          ) : null}
          {editingLinkedActivity ? (
            <div className="space-y-2 rounded-lg border p-3 text-sm">
              <p>This linked booking owns the date, time, title and location. You can edit notes here; open its booking to change the schedule.</p>
              {linkedTarget && onOpenBookingEditor ? (
                <Button type="button" variant="outline" size="sm" onClick={() => onOpenBookingEditor(linkedTarget)}>
                  Open booking editor
                </Button>
              ) : <p>Review this linked item in Bookings.</p>}
              <p className="text-xs">Save any notes before leaving this form.</p>
            </div>
          ) : modalMode?.type === 'edit-day' && getEntryActivities(modalMode.entry).some(isBookingOwnedActivity) ? (
            <p role="note" className="text-xs">This date is held by a linked booking. Change the schedule from Bookings; destination and focus are still editable.</p>
          ) : null}
          {/* Activity Name FIRST when adding/editing activity */}
          {modalMode?.type !== 'edit-day' ? (
            <>
              <Input
                label="Activity name"
                placeholder="e.g. Lunch in Fontainhas"
                value={activityName}
                onChangeText={setActivityName}
                disabled={Boolean(editingLinkedActivity)}
                autoFocus={!editingLinkedActivity}
                required={
                  modalMode?.type === 'activity' || modalMode?.type === 'edit-activity'
                }
              />

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input
                  label="Time (optional · empty = Anytime)"
                  type="time"
                  value={activityTime}
                  disabled={Boolean(editingLinkedActivity)}
                  onChangeText={setActivityTime}
                />

                <label
                  className="flex flex-col gap-1.5 text-xs font-semibold"
                  style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                >
                  Category
                  <select
                    value={activityCategory}
                    disabled={Boolean(editingLinkedActivity)}
                    onChange={(e) => setActivityCategory(e.target.value as ActivityCategory)}
                    className="w-full border px-3 py-2 font-medium"
                    style={TOKEN_SELECT_STYLE}
                  >
                    {ACTIVITY_CATEGORIES.map((cat) => (
                      <option key={cat.value} value={cat.value}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <Input
                label="Location (optional)"
                placeholder="Venue or neighbourhood"
                value={activityLocation}
                disabled={Boolean(editingLinkedActivity)}
                onChangeText={setActivityLocation}
              />

              <Input
                label="Notes (optional)"
                placeholder="Booking ref, tips, or reminders"
                value={activityNotes}
                onChangeText={setActivityNotes}
              />
            </>
          ) : null}

          {modalMode?.type === 'day' || modalMode?.type === 'edit-day' ? (
            <>
              {(() => {
                const realStops = formatPlannerStopOptions(orderedStops, tripTitle);
                const selectedIsPlaceholder = Boolean(
                  selectedStopId &&
                    orderedStops.some(
                      (s) => (s._id || s.id) === selectedStopId && isPlaceholderStop(s, tripTitle),
                    ),
                );
                if (realStops.length > 0) {
                  return (
                    <label
                      className="flex flex-col gap-1.5 text-xs font-semibold"
                      style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                    >
                      Destination stop
                      <select
                        value={selectedStopId}
                        onChange={(event) => {
                          setSelectedStopId(event.target.value);
                          const selected = orderedStops.find(
                            (s) => (s._id || s.id) === event.target.value,
                          );
                          if (selected) {
                            setDestination(
                              isPlaceholderStop(selected, tripTitle)
                                ? ''
                                : getStopDisplayLabel(selected, tripTitle),
                            );
                          } else {
                            setDestination('');
                          }
                        }}
                        className="w-full border px-3 py-2 font-medium"
                        style={TOKEN_SELECT_STYLE}
                      >
                        <option value="">No destination yet</option>
                        {selectedIsPlaceholder ? (
                          <option value={selectedStopId}>General (default)</option>
                        ) : null}
                        {realStops.map((stop) => (
                          <option key={stop.id} value={stop.id}>
                            {stop.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  );
                }
                return (
                  <Input
                    label="Destination"
                    placeholder="e.g. Panjim, Goa"
                    value={destination}
                    onChangeText={setDestination}
                  />
                );
              })()}

              <Input
                label="Day focus / tip (optional)"
                placeholder="e.g. North Goa beaches & fort sunset"
                value={theme}
                onChangeText={setTheme}
              />
            </>
          ) : null}
        </form>
      </Modal>

      {/* Move Activity to Another Day Modal */}
      <Modal
        isOpen={Boolean(moveModal)}
        onClose={() => { if (!movingRef.current) setMoveModal(null); }}
        title="Move activity to another day"
        description={moveModal ? `Choose a new date for "${moveModal.activity.activity}".` : undefined}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" disabled={isSaving} onClick={() => setMoveModal(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              isLoading={isSaving}
              disabled={isSaving || Boolean(moveReviewBlock) || !moveModal || moveModal.version !== planVersion || !itineraryMoveIntent(moveModal.sourceEntry.day, moveModal.activity, entries.find(entry => entry.date === moveTargetDate)?.day, moveModal.version)}
              onClick={() => void handleMoveActivity()}
            >
              Move Activity
            </Button>
          </div>
        }
      >
        <div className="space-y-2">
          {moveReviewBlock ? <p role="alert" className="rounded-lg border p-3 text-sm">{moveReviewBlock}</p> : null}
          <p className="text-xs" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
            Only saved days are available. Save a destination day first if needed; linked bookings must be rescheduled from their booking.
          </p>
          {entries.map((entry) => {
            const isCurrent = entry.date === moveModal?.sourceEntry.date;
            const isChosen = moveTargetDate === entry.date;
            const label = `${timelineLabel(entry)} · ${formatDayPillParts(entry.date).full}`;
            return (
              <button
                key={entry.key}
                type="button"
                disabled={isSaving || Boolean(moveReviewBlock) || !moveModal || moveModal.version !== planVersion || !itineraryMoveIntent(moveModal.sourceEntry.day, moveModal.activity, entry.day, moveModal.version)}
                onClick={() => setMoveTargetDate(entry.date)}
                className="flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-colors disabled:opacity-45 cursor-pointer"
                style={{
                  borderColor: isChosen
                    ? 'var(--token-semantic-colors-interaction-primary-default)'
                    : 'var(--token-semantic-colors-border-subtle)',
                  backgroundColor: isChosen
                    ? 'var(--token-semantic-colors-interaction-primary-soft)'
                    : 'var(--token-semantic-colors-surface-raised)',
                  color: 'var(--token-semantic-colors-text-primary)',
                }}
              >
                <span>
                  {label}
                  {entry.destination ? ` — ${entry.destination}` : ''}
                </span>
                {isCurrent ? (
                  <Badge variant="neutral" size="sm" label="Current" />
                ) : !(entry.day?.id ?? entry.day?._id) ? (
                  <Badge variant="neutral" size="sm" label="Save day first" />
                ) : null}
              </button>
            );
          })}
        </div>
      </Modal>

      {/* Auto-Plan Preview Modal */}
      <Modal
        isOpen={Boolean(autoPlanReview)}
        onClose={() => setAutoPlanReview(null)}
        title="Preview Auto-plan Draft"
        description="Review proposed days from your trip stops before applying. Existing custom days are preserved unless you confirm."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setAutoPlanReview(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              isLoading={generateMutation.isPending}
              disabled={Boolean(autoPlanReviewBlock)}
              onClick={() => void handleConfirmAutoPlan()}
            >
              Apply Auto-plan
            </Button>
          </div>
        }
      >
        {autoPlanReviewBlock ? <p role="alert" className="rounded-lg border p-3 text-sm">{autoPlanReviewBlock}</p> : null}
        <div className="space-y-2.5">
          {orderedStops.map((stop, idx) => (
            <div
              key={stop._id || stop.id || idx}
              className="flex items-center justify-between gap-2 rounded-xl border p-3 text-xs"
              style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
            >
              <div>
                <p className="font-bold" style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                  Stop {idx + 1}: {getStopDisplayLabel(stop, tripTitle)}
                </p>
                <p style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                  {stop.startDate ? formatDayPillParts(stop.startDate).full : 'Auto-assigned date'}
                </p>
              </div>
              <Badge variant="info" size="sm" label={stop.currency || baseCurrency} />
            </div>
          ))}
        </div>
      </Modal>

      {/* Linked Stay Details -> Direct "Add shared expense" Flow */}
      <Modal
        isOpen={Boolean(linkedStayDetail)}
        onClose={() => setLinkedStayDetail(null)}
        title={linkedStayDetail?.hotelName || 'Stay details'}
        description="Review accommodation booking details or log it as a shared group expense."
        footer={
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setLinkedStayDetail(null)}>
              Close
            </Button>
            {linkedStayDetail ? (
              <Button
                variant="primary"
                size="sm"
                leftIcon={<AppIcon name="receipt" size={14} />}
                onClick={() => {
                  const params = new URLSearchParams();
                  if (linkedStayDetail.hotelName) params.set('title', linkedStayDetail.hotelName);
                  if (linkedStayDetail.cost && linkedStayDetail.cost > 0) {
                    params.set('amount', String(linkedStayDetail.cost));
                  }
                  params.set('category', 'stay');
                  if (linkedStayDetail.stopId) params.set('stopId', linkedStayDetail.stopId);
                  setLinkedStayDetail(null);
                  router.push(`/trips/${tripId}/expenses/add?${params.toString()}`);
                }}
              >
                Add shared expense
              </Button>
            ) : null}
          </div>
        }
      >
        {linkedStayDetail ? (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl border p-2.5" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
                <span style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}>Check-in</span>
                <p className="mt-0.5 font-bold" style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                  {linkedStayDetail.checkIn ? formatDayPillParts(linkedStayDetail.checkIn).full : 'TBD'}
                </p>
              </div>
              <div className="rounded-xl border p-2.5" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
                <span style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}>Check-out</span>
                <p className="mt-0.5 font-bold" style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                  {linkedStayDetail.checkOut ? formatDayPillParts(linkedStayDetail.checkOut).full : 'TBD'}
                </p>
              </div>
            </div>
            {linkedStayDetail.address ? (
              <p style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                <strong>Address:</strong> {linkedStayDetail.address}
              </p>
            ) : null}
            {linkedStayDetail.confirmationNo ? (
              <p style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                <strong>Reference:</strong> #{linkedStayDetail.confirmationNo}
              </p>
            ) : null}
            {typeof linkedStayDetail.cost === 'number' && linkedStayDetail.cost > 0 ? (
              <p className="font-bold" style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                Booking amount: {formatCurrency(linkedStayDetail.cost, linkedStayDetail.currency || baseCurrency)}
                {' '}(not charged to group balances until logged via Add shared expense)
              </p>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

export default TripItineraryTimeline;
