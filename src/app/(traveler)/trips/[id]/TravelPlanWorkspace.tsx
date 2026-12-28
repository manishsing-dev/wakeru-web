'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { formatDateRange, formatShortDate } from '@/lib/formatters';
import type { ITravelPlan } from '@/types/travelPlan.types';
import type { IStop, ITripMember } from '@/types/trip.types';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { GlassCard } from '@/design-system/components/GlassCard';
import { SegmentedTabs, type SegmentedTabItem } from '@/design-system/components/SegmentedControl';
import { TripItineraryTimeline } from './TripItineraryTimeline';
import type { BookingEditTarget } from './bookingScheduleOwnership';
import { TravelPlanOverviewBar } from './TravelPlanOverviewBar';
import { TravelPlanLogisticsSections } from './TravelPlanLogisticsSections';
import { getActiveQueryScope } from '@/lib/queryScope';
import { partitionTravelPlanContacts } from './travelPlanContactUtils';
import { isCancelledBooking } from '@/lib/bookingCostSummary';
import { initialTripDate, selectPlannerBookingHighlight } from './travelPlanTimelineUtils';
import {
  TravelPlanChecklistPanel,
  TravelPlanContactsPanel,
  TravelPlanPackingAndDocs,
} from './TravelPlanPreparationSections';

type PlannerSectionKey = 'overview' | 'bookings' | 'preparation' | 'contacts';

interface TravelPlanWorkspaceProps {
  tripId: string;
  tripTitle?: string;
  tripStatus?: string;
  tripStartDate: string;
  tripEndDate?: string;
  plannedGroupSize?: number;
  baseCurrency: string;
  stops: IStop[];
  members?: ITripMember[];
  plan: ITravelPlan;
  canEdit: boolean;
  onOpenMoreTools?: () => void;
  onRefreshPlan?: () => void;
}

export function TravelPlanWorkspace({
  tripId,
  tripTitle = 'Trip',
  tripStatus,
  tripStartDate,
  tripEndDate,
  plannedGroupSize,
  baseCurrency,
  stops,
  members = [],
  plan,
  canEdit,
  onOpenMoreTools,
  onRefreshPlan,
}: TravelPlanWorkspaceProps) {
  const [section, setSection] = useState<PlannerSectionKey>('overview');
  const [bookingEditTarget, setBookingEditTarget] = useState<BookingEditTarget | null>(null);
  const changeSection = (next: PlannerSectionKey) => { setBookingEditTarget(null); setSection(next); };
  const openBookingEditor = (target: BookingEditTarget) => {
    setBookingEditTarget(target);
    setSection('bookings');
  };
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [selectedDateKey, setSelectedDateKey] = useState<string>('');
  const [addActivityTrigger, setAddActivityTrigger] = useState(0);

  const itineraryDays = useMemo(() => plan.itinerary ?? [], [plan.itinerary]);
  const checklist = useMemo(() => plan.checklist ?? [], [plan.checklist]);
  const flights = useMemo(() => plan.flightDetails ?? [], [plan.flightDetails]);
  const accommodations = useMemo(
    () => plan.accommodationDetails ?? [],
    [plan.accommodationDetails],
  );
  const transports = useMemo(() => plan.transportDetails ?? [], [plan.transportDetails]);
  const docsCount = plan.documents?.length ?? 0;

  // Honest saved contacts count (only count contacts with real phone, email, or address)
  const rawContacts = useMemo(
    () =>
      (plan.importantContacts?.length ? plan.importantContacts : plan.emergencyContacts) ??
      [],
    [plan.emergencyContacts, plan.importantContacts],
  );
  const savedContactsCount = useMemo(
    () => partitionTravelPlanContacts(rawContacts).savedContacts.length,
    [rawContacts],
  );

  const activeMembersCount = useMemo(() => {
    const active = members.filter((m) => m.isActive !== false);
    return active.length > 0 ? active.length : 1;
  }, [members]);

  const bookingsCount = flights.length + accommodations.length + transports.length;

  const tabs: SegmentedTabItem<PlannerSectionKey>[] = [
    {
      key: 'overview',
      label: 'Itinerary & Checklist',
      count: itineraryDays.length + checklist.length,
    },
    {
      key: 'bookings',
      label: 'Bookings',
      count: bookingsCount,
    },
    {
      key: 'preparation',
      label: 'Packing & Docs',
      count: docsCount,
    },
    {
      key: 'contacts',
      label: 'Contacts',
      count: savedContactsCount,
    },
  ];

  // Actionable organiser needs replacing vague "0% Readiness"
  const todayIso = new Date().toISOString().slice(0, 10);
  const openTasks = checklist.filter((i) => !i.checked);
  const tasksDueToday = openTasks.filter(
    (i) => i.dueDate && i.dueDate.slice(0, 10) === todayIso,
  );
  const unownedTasks = openTasks.filter((i) => !i.assignedTo && !i.assignedToName);
  const missingCategories: string[] = [];
  if (!flights.some(item => !isCancelledBooking(item.status))) missingCategories.push('flight');
  if (!accommodations.some(item => !isCancelledBooking(item.status))) missingCategories.push('stay');
  if (!transports.some(item => !isCancelledBooking(item.status))) missingCategories.push('transit');

  // Show Upcoming Booking ONLY if not already shown inside the selected timeline day (never duplicate Hotel check-in)
  const effectiveSelectedIso = (
    selectedDateKey ||
    initialTripDate(tripStartDate, tripEndDate, todayIso)
  ).slice(0, 10);
  const selectedDayObj = itineraryDays.find(
    (d) => (d.date || '').slice(0, 10) === effectiveSelectedIso,
  );
  const selectedDayLinkedIds = useMemo(
    () =>
      new Set(
        (selectedDayObj?.activities ?? [])
          .map((a) => a.linkedBookingId)
          .filter(Boolean) as string[],
      ),
    [selectedDayObj?.activities],
  );

  const bookingHighlight = selectPlannerBookingHighlight({
    accommodations,
    flights,
    transports,
    selectedDayLinkedIds,
    selectedDayActivities: selectedDayObj?.activities,
    todayIso,
  });

  // Next stop directions URL for read-only travellers
  const nextStop = stops.find((s) => Boolean(s.city || s.name || s.location?.formattedAddress));
  const directionsQuery = nextStop?.location?.formattedAddress || nextStop?.city || nextStop?.name || '';
  const directionsUrl = directionsQuery
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(directionsQuery)}`
    : '';

  const handlePrimaryPlannerAction = () => {
    if (canEdit) {
      if (section !== 'overview') {
        changeSection('overview');
      }
      setAddActivityTrigger((n) => n + 1);
    } else if (directionsUrl && typeof window !== 'undefined') {
      window.open(directionsUrl, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <div className="space-y-4 pb-20 lg:pb-5">
      {/* Compact Planner Header */}
      <GlassCard variant="medium" padding="md" className="rounded-2xl">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <nav
              aria-label="Planner breadcrumb"
              className="flex flex-wrap items-center gap-1.5 text-xs"
              style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
            >
              <Link href="/trips" className="hover:underline">
                Trips
              </Link>
              <span>/</span>
              <span className="truncate font-medium" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                {tripTitle}
              </span>
              <span>/</span>
              <span className="font-semibold" style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                Planner
              </span>
            </nav>

            <h1
              className="truncate text-2xl font-extrabold tracking-tight sm:text-3xl"
              style={{ color: 'var(--token-semantic-colors-text-primary)' }}
            >
              {tripTitle}
            </h1>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
              <span className="inline-flex items-center gap-1.5 font-medium">
                <AppIcon name="calendar" size={13} />
                {formatDateRange(tripStartDate, tripEndDate || tripStartDate)} · {activeMembersCount}{' '}
                {activeMembersCount === 1 ? 'traveller' : 'travellers'}
              </span>
              <button
                type="button"
                onClick={() => setDetailsOpen((o) => !o)}
                className="inline-flex cursor-pointer items-center gap-1 font-semibold hover:underline"
                style={{ color: 'var(--token-semantic-colors-interaction-primary-default)' }}
              >
                <AppIcon name={detailsOpen ? 'chevron-up' : 'chevron-down'} size={13} />
                <span>{detailsOpen ? 'Hide trip details' : 'Trip details & budget'}</span>
              </button>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {onOpenMoreTools ? (
              <Button
                variant="outline"
                size="sm"
                onClick={onOpenMoreTools}
                leftIcon={<AppIcon name="more-horizontal" size={15} />}
              >
                More
              </Button>
            ) : null}

            {canEdit ? (
              <Button
                variant="primary"
                size="sm"
                onClick={handlePrimaryPlannerAction}
                leftIcon={<AppIcon name="plus" size={15} />}
                className="hidden sm:inline-flex"
              >
                Add activity
              </Button>
            ) : directionsUrl ? (
              <Button
                variant="primary"
                size="sm"
                onClick={handlePrimaryPlannerAction}
                leftIcon={<AppIcon name="map-pin" size={15} />}
                className="hidden sm:inline-flex"
              >
                Open directions
              </Button>
            ) : null}
          </div>
        </div>
      </GlassCard>

      {/* Collapsible Trip Details & Plan Budget Disclosure */}
      {detailsOpen ? (
        <TravelPlanOverviewBar
          tripId={tripId}
          tripStatus={tripStatus}
          joinedMemberCount={activeMembersCount}
          plannedGroupSize={plannedGroupSize}
          baseCurrency={baseCurrency}
          plan={plan}
          canEdit={canEdit}
        />
      ) : null}

      {/* Planner Sub-Navigation */}
      <SegmentedTabs
        tabs={tabs}
        activeKey={section}
        onChange={changeSection}
        size="sm"
        ariaLabel="Travel planner sections"
      />

      {section === 'overview' ? (
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
          {/* Wide Left Column: Date Strip + Active Day Timeline */}
          <div className="lg:col-span-8">
            <TripItineraryTimeline
              tripId={tripId}
              tripTitle={tripTitle}
              tripStartDate={tripStartDate}
              tripEndDate={tripEndDate}
              stops={stops}
              days={itineraryDays}
              planVersion={plan.version}
              itineraryRevisionProtocol={plan.itineraryRevisionProtocol}
              flights={flights}
              accommodations={accommodations}
              transportDetails={transports}
              baseCurrency={baseCurrency}
              canEdit={canEdit}
              selectedDateKey={selectedDateKey}
              onSelectDateKey={setSelectedDateKey}
              externalAddTrigger={addActivityTrigger}
              onOpenBookingEditor={openBookingEditor}
              onRefreshPlan={onRefreshPlan}
            />
          </div>

          {/* Narrow Right Column: Checklist + Needs Attention + Unlinked Booking */}
          <div className="space-y-4 lg:col-span-4">
            <TravelPlanChecklistPanel
              tripId={tripId}
              checklist={checklist}
              members={members}
              canEdit={canEdit}
            />

            {/* Actionable Organiser Tasks (Replaces vague Readiness %) */}
            {(missingCategories.length > 0 ||
              tasksDueToday.length > 0 ||
              unownedTasks.length > 0) ? (
              <GlassCard variant="medium" padding="md" className="space-y-2.5 rounded-2xl">
                <div className="flex items-center justify-between gap-2">
                  <p
                    className="text-sm font-bold"
                    style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                  >
                    Needs attention
                  </p>
                  <Badge
                    variant="warning"
                    size="sm"
                    label={`${missingCategories.length + tasksDueToday.length + (unownedTasks.length > 0 ? 1 : 0)}`}
                  />
                </div>

                <div className="max-h-[220px] space-y-1.5 overflow-y-auto pr-1 text-xs">
                  {missingCategories.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => changeSection('bookings')}
                      className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-colors hover:bg-surface-muted"
                      style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                    >
                      <span style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                        <strong>{missingCategories.length}</strong>{' '}
                        {missingCategories.length === 1 ? 'booking' : 'bookings'} missing (
                        {missingCategories.join(', ')})
                      </span>
                      <AppIcon name="chevron-right" size={13} />
                    </button>
                  ) : null}

                  {tasksDueToday.length > 0 ? (
                    <div
                      className="rounded-xl border px-3 py-2 font-medium"
                      style={{
                        borderColor: 'var(--token-semantic-colors-feedback-warning-border)',
                        backgroundColor: 'var(--token-semantic-colors-feedback-warning-background)',
                        color: 'var(--token-semantic-colors-feedback-warning-text)',
                      }}
                    >
                      {tasksDueToday.length} {tasksDueToday.length === 1 ? 'task' : 'tasks'} due today:{' '}
                      {tasksDueToday.map((t) => t.item).join(', ')}
                    </div>
                  ) : null}

                  {unownedTasks.slice(0, 2).map((task, idx) => (
                    <div
                      key={task._id || `${task.item}-${idx}`}
                      className="flex items-center justify-between gap-2 rounded-xl border px-3 py-2"
                      style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                    >
                      <span className="truncate" style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                        {task.item} · <span style={{ color: 'var(--token-semantic-colors-feedback-warning-text)' }}>needs an owner</span>
                      </span>
                    </div>
                  ))}
                </div>
              </GlassCard>
            ) : null}

            {/* Active/Upcoming Booking Card (honest ongoing vs future state — WAK-32) */}
            {bookingHighlight ? (
              <GlassCard variant="medium" padding="md" className="space-y-2 rounded-2xl">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <p
                      className="text-sm font-bold"
                      style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                    >
                      {bookingHighlight.heading}
                    </p>
                    <Badge
                      size="sm"
                      variant={bookingHighlight.state === 'ongoing' ? 'success' : 'info'}
                      label={bookingHighlight.badgeLabel}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => changeSection('bookings')}
                    className="cursor-pointer text-xs font-semibold hover:underline"
                    style={{ color: 'var(--token-semantic-colors-interaction-primary-default)' }}
                  >
                    All bookings
                  </button>
                </div>
                <div className="flex items-center gap-2.5">
                  <span
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-xl"
                    style={{
                      backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
                      color: 'var(--token-semantic-colors-interaction-primary-default)',
                    }}
                  >
                    <AppIcon name={bookingHighlight.icon} size={16} />
                  </span>
                  <div className="min-w-0">
                    <p
                      className="truncate text-sm font-bold"
                      style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                    >
                      {bookingHighlight.title}
                    </p>
                    <p className="text-xs" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                      {bookingHighlight.state === 'ongoing'
                        ? `Checked in ${formatShortDate(bookingHighlight.primaryDateIso)}${
                            bookingHighlight.secondaryDateIso
                              ? ` · Checkout ${formatShortDate(bookingHighlight.secondaryDateIso)}`
                              : ''
                          }`
                        : `${formatShortDate(bookingHighlight.primaryDateIso)}${
                            bookingHighlight.time ? ` · ${bookingHighlight.time}` : ''
                          }${
                            bookingHighlight.secondaryDateIso
                              ? ` – ${formatShortDate(bookingHighlight.secondaryDateIso)}`
                              : ''
                          }`}
                    </p>
                  </div>
                </div>
              </GlassCard>
            ) : null}
          </div>
        </div>
      ) : null}

      {section === 'bookings' ? (
        <TravelPlanLogisticsSections
          tripId={tripId}
          baseCurrency={baseCurrency}
          stops={stops}
          plan={plan}
          canEdit={canEdit}
          initialBookingEdit={bookingEditTarget}
          onRefreshPlan={onRefreshPlan}
          onOpenItineraryDate={(isoDate) => {
            setSelectedDateKey(isoDate);
            changeSection('overview');
          }}
        />
      ) : null}

      {section === 'preparation' ? (
        <TravelPlanPackingAndDocs
          key={JSON.stringify([tripId, getActiveQueryScope()])}
          tripId={tripId}
          plan={plan}
          canEdit={canEdit}
          members={members}
        />
      ) : null}

      {section === 'contacts' ? (
        <TravelPlanContactsPanel
          key={JSON.stringify([tripId, getActiveQueryScope()])}
          tripId={tripId}
          canEdit={canEdit}
        />
      ) : null}

      {/* Mobile Sticky Thumb-Reach Primary Action */}
      {(canEdit || directionsUrl) ? (
        <div
          className="glass-panel-prominent fixed inset-x-0 bottom-0 z-30 border-t px-4 py-2.5 sm:hidden"
          style={{
            paddingBottom: 'max(0.65rem, env(safe-area-inset-bottom, 0px))',
          }}
        >
          <Button
            variant="primary"
            size="md"
            className="w-full"
            onClick={handlePrimaryPlannerAction}
            leftIcon={<AppIcon name={canEdit ? 'plus' : 'map-pin'} size={16} />}
          >
            {canEdit ? 'Add activity' : 'Open directions'}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
