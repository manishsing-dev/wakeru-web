'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  useAddAccommodation,
  useAddFlight,
  useAddItineraryDay,
  useAddTransport,
  useDeleteAccommodation,
  useDeleteFlight,
  useDeleteTransport,
  useUpcomingFlights,
  useUpdateAccommodation,
  useUpdateFlight,
  useUpdateItineraryDay,
  useUpdateTransport,
} from '@/hooks/useTravelPlan';
import { formatCurrency, formatShortDate } from '@/lib/formatters';
import { showConfirmDialog } from '@/stores/dialog.store';
import { showToast } from '@/stores/toast.store';
import type {
  IAccommodationDetail,
  IFlightDetail,
  ITransportDetail,
  ITravelPlan,
} from '@/types/travelPlan.types';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Input } from '@/design-system/components/Input';
import { Modal } from '@/design-system/components/Modal';

interface TravelPlanLogisticsSectionsProps {
  tripId: string;
  baseCurrency: string;
  plan: ITravelPlan;
  canEdit: boolean;
}

type LogisticsTab = 'all' | 'flights' | 'stays' | 'transport';

const TRANSPORT_TYPES: Array<{
  value: 'train' | 'bus' | 'taxi' | 'ferry' | 'cab' | 'car rental' | 'other';
  label: string;
}> = [
  { value: 'train', label: 'Train' },
  { value: 'bus', label: 'Bus' },
  { value: 'taxi', label: 'Taxi' },
  { value: 'cab', label: 'Cab' },
  { value: 'ferry', label: 'Ferry' },
  { value: 'car rental', label: 'Car rental' },
  { value: 'other', label: 'Other' },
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

function getNightsCount(checkIn?: string, checkOut?: string): number | null {
  if (!checkIn || !checkOut) return null;
  const start = new Date(`${checkIn.slice(0, 10)}T00:00:00Z`).getTime();
  const end = new Date(`${checkOut.slice(0, 10)}T00:00:00Z`).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
  return Math.round((end - start) / 86_400_000);
}

function getTransportIcon(type?: string): string {
  switch (type) {
    case 'train':
      return 'navigation';
    case 'ferry':
      return 'compass';
    default:
      return 'car';
  }
}

export function TravelPlanLogisticsSections({
  tripId,
  baseCurrency,
  plan,
  canEdit,
}: TravelPlanLogisticsSectionsProps) {
  const router = useRouter();
  const { data: upcomingFlights = [] } = useUpcomingFlights(tripId);
  const addFlightMutation = useAddFlight(tripId);
  const updateFlightMutation = useUpdateFlight(tripId);
  const deleteFlightMutation = useDeleteFlight(tripId);

  const addAccommodationMutation = useAddAccommodation(tripId);
  const updateAccommodationMutation = useUpdateAccommodation(tripId);
  const deleteAccommodationMutation = useDeleteAccommodation(tripId);

  const addTransportMutation = useAddTransport(tripId);
  const updateTransportMutation = useUpdateTransport(tripId);
  const deleteTransportMutation = useDeleteTransport(tripId);
  const addItineraryDayMutation = useAddItineraryDay(tripId);
  const updateItineraryDayMutation = useUpdateItineraryDay(tripId);

  const linkToItinerary = async (opts: {
    date?: string;
    time?: string;
    title: string;
    category: 'stay' | 'transit';
    location?: string;
    bookingType: 'stay' | 'flight' | 'transport';
    bookingId?: string;
  }) => {
    const isoDate = (opts.date || '').slice(0, 10);
    if (!isoDate) {
      showToast.warning('Date required', 'Add a check-in or travel date first.');
      return;
    }
    const existingDays = plan.itinerary ?? [];
    const targetDay = existingDays.find((d) => (d.date || '').slice(0, 10) === isoDate);
    const activityItem = {
      time: opts.time || (opts.bookingType === 'stay' ? '15:00' : '10:00'),
      activity: opts.title,
      category: opts.category,
      ...(opts.location ? { location: opts.location } : {}),
      linkedBookingType: opts.bookingType,
      ...(opts.bookingId ? { linkedBookingId: opts.bookingId } : {}),
    };

    try {
      if (targetDay?._id) {
        const nextActivities = [...(targetDay.activities ?? []), activityItem];
        await updateItineraryDayMutation.mutateAsync({
          dayId: targetDay._id,
          data: { activities: nextActivities },
        });
      } else {
        await addItineraryDayMutation.mutateAsync({
          dayNumber: existingDays.length + 1,
          date: isoDate,
          destination: opts.location || '',
          activities: [activityItem],
        });
      }
      showToast.success('Shown in itinerary', `${opts.title} linked to ${formatShortDate(isoDate)} without adding an expense.`);
    } catch (err) {
      showToast.fromError(err, 'Could not link booking to itinerary');
    }
  };

  const openLinkedExpense = (opts: {
    title: string;
    amount?: number;
    category: 'stay' | 'transport';
    stopId?: string;
  }) => {
    const params = new URLSearchParams();
    if (opts.title) params.set('title', opts.title);
    if (typeof opts.amount === 'number' && opts.amount > 0) {
      params.set('amount', String(opts.amount));
    }
    params.set('category', opts.category);
    if (opts.stopId) params.set('stopId', opts.stopId);
    router.push(`/trips/${tripId}/expenses/add?${params.toString()}`);
  };

  const [activeTab, setActiveTab] = useState<LogisticsTab>('all');

  // Flight modal state
  const [flightModalOpen, setFlightModalOpen] = useState(false);
  const [editingFlightId, setEditingFlightId] = useState<string | null>(null);
  const [flightDraft, setFlightDraft] = useState({
    type: 'departure' as IFlightDetail['type'],
    airline: '',
    flightNo: '',
    from: '',
    to: '',
    date: '',
    time: '',
    duration: '',
    terminal: '',
    gate: '',
    bookingRef: '',
    cost: '0',
    currency: baseCurrency,
    status: 'pending' as NonNullable<IFlightDetail['status']>,
  });

  // Accommodation modal state
  const [stayModalOpen, setStayModalOpen] = useState(false);
  const [editingStayId, setEditingStayId] = useState<string | null>(null);
  const [stayDraft, setStayDraft] = useState({
    hotelName: '',
    address: '',
    checkIn: '',
    checkOut: '',
    confirmationNo: '',
    contact: '',
    cost: '0',
    currency: baseCurrency,
    notes: '',
  });

  // Transport modal state
  const [transportModalOpen, setTransportModalOpen] = useState(false);
  const [editingTransportId, setEditingTransportId] = useState<string | null>(null);
  const [transportDraft, setTransportDraft] = useState({
    type: 'train' as (typeof TRANSPORT_TYPES)[number]['value'],
    operator: '',
    pnr: '',
    from: '',
    to: '',
    date: '',
    time: '',
    duration: '',
    bookingRef: '',
    cost: '0',
    currency: baseCurrency,
    notes: '',
  });

  const flights = plan.flightDetails ?? [];
  const stays = plan.accommodationDetails ?? [];
  const transports = plan.transportDetails ?? [];
  const totalBookings = flights.length + stays.length + transports.length;

  const totalLogisticsCost = useMemo(() => {
    const flightSum = flights.reduce((sum, f) => sum + (Number(f.cost) || 0), 0);
    const staySum = stays.reduce((sum, s) => sum + (Number(s.cost) || 0), 0);
    const transportSum = transports.reduce((sum, t) => sum + (Number(t.cost) || 0), 0);
    return flightSum + staySum + transportSum;
  }, [flights, stays, transports]);

  const openFlightModal = (flight?: IFlightDetail) => {
    setEditingFlightId(flight?._id ?? null);
    setFlightDraft({
      type: flight?.type ?? 'departure',
      airline: flight?.airline ?? '',
      flightNo: flight?.flightNo ?? '',
      from: flight?.from ?? '',
      to: flight?.to ?? '',
      date: flight?.date ? flight.date.slice(0, 10) : '',
      time: flight?.time ?? '',
      duration: flight?.duration ?? '',
      terminal: flight?.terminal ?? '',
      gate: flight?.gate ?? '',
      bookingRef: flight?.bookingRef ?? flight?.confirmationNo ?? '',
      cost: String(flight?.cost ?? 0),
      currency: flight?.currency ?? baseCurrency,
      status: flight?.status ?? 'pending',
    });
    setFlightModalOpen(true);
  };

  const openStayModal = (stay?: IAccommodationDetail) => {
    setEditingStayId(stay?._id ?? null);
    setStayDraft({
      hotelName: stay?.hotelName ?? '',
      address: stay?.address ?? '',
      checkIn: stay?.checkIn ? stay.checkIn.slice(0, 10) : '',
      checkOut: stay?.checkOut ? stay.checkOut.slice(0, 10) : '',
      confirmationNo: stay?.confirmationNo ?? '',
      contact: stay?.contact ?? '',
      cost: String(stay?.cost ?? 0),
      currency: stay?.currency ?? baseCurrency,
      notes: stay?.notes ?? '',
    });
    setStayModalOpen(true);
  };

  const openTransportModal = (item?: ITransportDetail) => {
    setEditingTransportId(item?._id ?? null);
    const normalizedType =
      item?.type === 'car-rental'
        ? 'car rental'
        : TRANSPORT_TYPES.some((t) => t.value === item?.type)
          ? (item?.type as (typeof TRANSPORT_TYPES)[number]['value'])
          : 'other';
    setTransportDraft({
      type: normalizedType,
      operator: item?.operator ?? '',
      pnr: item?.pnr ?? '',
      from: item?.from ?? '',
      to: item?.to ?? '',
      date: item?.date ? item.date.slice(0, 10) : '',
      time: item?.time ?? '',
      duration: item?.duration ?? '',
      bookingRef: item?.bookingRef ?? '',
      cost: String(item?.cost ?? 0),
      currency: item?.currency ?? baseCurrency,
      notes: item?.notes ?? '',
    });
    setTransportModalOpen(true);
  };

  const handleSaveFlight = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      type: flightDraft.type,
      airline: flightDraft.airline.trim(),
      flightNo: flightDraft.flightNo.trim(),
      from: flightDraft.from.trim(),
      to: flightDraft.to.trim(),
      ...(flightDraft.date ? { date: flightDraft.date } : {}),
      time: flightDraft.time.trim(),
      ...(flightDraft.duration.trim() ? { duration: flightDraft.duration.trim() } : {}),
      ...(flightDraft.terminal.trim() ? { terminal: flightDraft.terminal.trim() } : {}),
      ...(flightDraft.gate.trim() ? { gate: flightDraft.gate.trim() } : {}),
      ...(flightDraft.bookingRef.trim()
        ? { bookingRef: flightDraft.bookingRef.trim() }
        : {}),
      cost: Math.max(0, Number(flightDraft.cost) || 0),
      currency: (flightDraft.currency || baseCurrency).trim().toUpperCase().slice(0, 3),
      status: flightDraft.status,
    };

    try {
      if (editingFlightId) {
        await updateFlightMutation.mutateAsync({
          flightId: editingFlightId,
          data: payload,
        });
        showToast.success('Flight updated', 'Flight details saved.');
      } else {
        await addFlightMutation.mutateAsync(payload);
        showToast.success('Flight added', 'Flight added to your trip plan.');
      }
      setFlightModalOpen(false);
    } catch (err) {
      showToast.fromError(err, 'Could not save flight');
    }
  };

  const handleDeleteFlight = (flightId: string, label: string) => {
    showConfirmDialog({
      title: 'Delete flight',
      message: `Remove ${label} from saved flights?`,
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: () => {
        void deleteFlightMutation
          .mutateAsync(flightId)
          .then(() => showToast.success('Flight removed'))
          .catch((err) => showToast.fromError(err, 'Could not delete flight'));
      },
    });
  };

  const handleSaveStay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      stayDraft.checkIn &&
      stayDraft.checkOut &&
      stayDraft.checkOut < stayDraft.checkIn
    ) {
      showToast.error(
        'Invalid dates',
        'Check-out date must be after or equal to check-in date.',
      );
      return;
    }

    const payload = {
      hotelName: stayDraft.hotelName.trim(),
      address: stayDraft.address.trim(),
      ...(stayDraft.checkIn ? { checkIn: stayDraft.checkIn } : {}),
      ...(stayDraft.checkOut ? { checkOut: stayDraft.checkOut } : {}),
      confirmationNo: stayDraft.confirmationNo.trim(),
      contact: stayDraft.contact.trim(),
      cost: Math.max(0, Number(stayDraft.cost) || 0),
      currency: (stayDraft.currency || baseCurrency).trim().toUpperCase().slice(0, 3),
      notes: stayDraft.notes.trim(),
    };

    try {
      if (editingStayId) {
        await updateAccommodationMutation.mutateAsync({
          accommodationId: editingStayId,
          data: payload,
        });
        showToast.success('Stay updated', 'Accommodation details saved.');
      } else {
        await addAccommodationMutation.mutateAsync(payload);
        showToast.success('Stay added', 'Accommodation added to plan.');
      }
      setStayModalOpen(false);
    } catch (err) {
      showToast.fromError(err, 'Could not save stay');
    }
  };

  const handleDeleteStay = (accommodationId: string, label: string) => {
    showConfirmDialog({
      title: 'Delete stay',
      message: `Remove ${label} from accommodations?`,
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: () => {
        void deleteAccommodationMutation
          .mutateAsync(accommodationId)
          .then(() => showToast.success('Stay removed'))
          .catch((err) => showToast.fromError(err, 'Could not delete stay'));
      },
    });
  };

  const handleSaveTransport = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      type: transportDraft.type,
      operator: transportDraft.operator.trim(),
      pnr: transportDraft.pnr.trim(),
      from: transportDraft.from.trim(),
      to: transportDraft.to.trim(),
      ...(transportDraft.date ? { date: transportDraft.date } : {}),
      time: transportDraft.time.trim(),
      ...(transportDraft.duration.trim()
        ? { duration: transportDraft.duration.trim() }
        : {}),
      ...(transportDraft.bookingRef.trim()
        ? { bookingRef: transportDraft.bookingRef.trim() }
        : {}),
      cost: Math.max(0, Number(transportDraft.cost) || 0),
      currency: (transportDraft.currency || baseCurrency).trim().toUpperCase().slice(0, 3),
      notes: transportDraft.notes.trim(),
    };

    try {
      if (editingTransportId) {
        await updateTransportMutation.mutateAsync({
          transportId: editingTransportId,
          data: payload,
        });
        showToast.success('Transport updated', 'Transit leg saved.');
      } else {
        await addTransportMutation.mutateAsync(payload);
        showToast.success('Transport added', 'Transit leg added to plan.');
      }
      setTransportModalOpen(false);
    } catch (err) {
      showToast.fromError(err, 'Could not save transport');
    }
  };

  const handleDeleteTransport = (transportId: string, label: string) => {
    showConfirmDialog({
      title: 'Delete transport leg',
      message: `Remove ${label} from local transport?`,
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: () => {
        void deleteTransportMutation
          .mutateAsync(transportId)
          .then(() => showToast.success('Transport removed'))
          .catch((err) => showToast.fromError(err, 'Could not delete transport'));
      },
    });
  };

  const showFlights = activeTab === 'all' || activeTab === 'flights';
  const showStays = activeTab === 'all' || activeTab === 'stays';
  const showTransport = activeTab === 'all' || activeTab === 'transport';

  const tabs: Array<{ key: LogisticsTab; label: string; count: number; icon: string }> = [
    { key: 'all', label: 'All', count: totalBookings, icon: 'layers' },
    { key: 'flights', label: 'Flights', count: flights.length, icon: 'plane' },
    { key: 'stays', label: 'Stays', count: stays.length, icon: 'hotel' },
    { key: 'transport', label: 'Transit', count: transports.length, icon: 'car' },
  ];

  return (
    <section
      className="overflow-hidden border"
      style={{
        borderRadius: 'var(--token-semantic-radii-card)',
        borderColor: 'var(--token-semantic-colors-border-subtle)',
        backgroundColor: 'var(--token-semantic-colors-surface-raised)',
        boxShadow: 'var(--token-semantic-shadows-card)',
      }}
      aria-label="Trip bookings and logistics"
    >
      {/* Top Header */}
      <div
        className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3.5 sm:px-6"
        style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
      >
        <div className="flex min-w-0 items-center gap-3">
          <span
            className="grid h-9 w-9 shrink-0 place-items-center border"
            style={{
              borderRadius: 'var(--token-semantic-radii-control)',
              borderColor: 'var(--token-semantic-colors-border-subtle)',
              backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
              color: 'var(--token-semantic-colors-interaction-primary-default)',
            }}
          >
            <AppIcon name="briefcase" size={17} />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                className="truncate text-base font-bold"
                style={{ color: 'var(--token-semantic-colors-text-primary)' }}
              >
                Bookings &amp; Logistics
              </h2>
              {totalLogisticsCost > 0 ? (
                <Badge variant="neutral" size="sm">
                  {formatCurrency(totalLogisticsCost, baseCurrency)}
                </Badge>
              ) : null}
            </div>
            <p
              className="truncate text-xs"
              style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
            >
              {totalBookings} {totalBookings === 1 ? 'booking' : 'bookings'} saved across flights,
              stays &amp; local transit
            </p>
          </div>
        </div>

        {/* Segmented Filter Tabs */}
        <div
          role="tablist"
          aria-label="Filter logistics"
          className="flex items-center gap-1 overflow-x-auto border p-1 scrollbar-none"
          style={{
            borderRadius: 'var(--token-semantic-radii-pill)',
            borderColor: 'var(--token-semantic-colors-border-subtle)',
            backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
          }}
        >
          {tabs.map((tab) => {
            const selected = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveTab(tab.key)}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-colors"
                style={{
                  backgroundColor: selected
                    ? 'var(--token-semantic-colors-interaction-primary-default)'
                    : 'transparent',
                  color: selected
                    ? 'var(--token-semantic-colors-interaction-on-primary)'
                    : 'var(--token-semantic-colors-text-secondary)',
                }}
              >
                <AppIcon name={tab.icon} size={13} />
                <span>{tab.label}</span>
                <span className="opacity-80 tabular-nums">{tab.count}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-5 p-4 sm:p-6">
        {/* Upcoming Flight Callout */}
        {upcomingFlights.length > 0 ? (
          <div
            className="flex flex-wrap items-center justify-between gap-2.5 border border-l-4 px-3.5 py-2.5 text-xs"
            style={{
              borderRadius: 'var(--token-semantic-radii-control)',
              borderColor: 'var(--token-semantic-colors-border-subtle)',
              borderLeftColor: 'var(--token-semantic-colors-interaction-primary-default)',
              backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
            }}
          >
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <AppIcon
                name="plane"
                size={15}
                color="var(--token-semantic-colors-interaction-primary-default)"
                className="shrink-0"
              />
              <span
                className="font-bold"
                style={{ color: 'var(--token-semantic-colors-text-primary)' }}
              >
                Next flight: {upcomingFlights[0].from || 'Origin'} →{' '}
                {upcomingFlights[0].to || 'Destination'}
              </span>
              <span style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                {upcomingFlights[0].date ? formatShortDate(upcomingFlights[0].date) : ''}
                {upcomingFlights[0].time ? ` at ${upcomingFlights[0].time}` : ''}
              </span>
            </div>
            <Badge variant="info" size="sm">
              {upcomingFlights.length} upcoming
            </Badge>
          </div>
        ) : null}

        {/* Flights Section */}
        {showFlights ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h3
                  className="text-sm font-bold"
                  style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                >
                  Flights
                </h3>
                <Badge variant="neutral" size="sm">
                  {flights.length}
                </Badge>
              </div>
              {canEdit ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => openFlightModal()}
                  leftIcon={<AppIcon name="plus" size={14} />}
                >
                  Add flight
                </Button>
              ) : null}
            </div>

            {flights.length === 0 ? (
              <div
                className="flex flex-col items-center justify-center gap-1.5 border border-dashed px-4 py-6 text-center"
                style={{
                  borderRadius: 'var(--token-semantic-radii-control)',
                  borderColor: 'var(--token-semantic-colors-border-default)',
                  backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                }}
              >
                <AppIcon
                  name="plane"
                  size={18}
                  color="var(--token-semantic-colors-text-tertiary)"
                />
                <p
                  className="text-xs font-medium"
                  style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                >
                  No flights added yet.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {flights.map((flight, index) => {
                  const refCode = flight.bookingRef || flight.confirmationNo;
                  return (
                    <article
                      key={flight._id || `${flight.flightNo}-${index}`}
                      className="flex flex-col justify-between gap-3 border p-4 transition-colors hover:bg-surface-muted"
                      style={{
                        borderRadius: 'var(--token-semantic-radii-control)',
                        borderColor: 'var(--token-semantic-colors-border-subtle)',
                        backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                      }}
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span
                              className="grid h-10 w-10 shrink-0 place-items-center border"
                              style={{
                                borderRadius: 'var(--token-semantic-radii-control)',
                                borderColor: 'var(--token-semantic-colors-border-subtle)',
                                backgroundColor: 'var(--token-semantic-colors-surface-raised)',
                                color: 'var(--token-semantic-colors-interaction-primary-default)',
                              }}
                            >
                              <AppIcon name="plane" size={16} />
                            </span>
                            <div className="min-w-0">
                              <p
                                className="truncate text-sm font-bold"
                                style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                              >
                                {flight.from || 'Origin'} → {flight.to || 'Destination'}
                              </p>
                              <p
                                className="truncate text-xs"
                                style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                              >
                                {[flight.airline, flight.flightNo, flight.type]
                                  .filter(Boolean)
                                  .join(' · ') || 'Flight leg'}
                              </p>
                            </div>
                          </div>

                          <Badge
                            variant={
                              flight.status === 'confirmed'
                                ? 'success'
                                : flight.status === 'cancelled'
                                  ? 'danger'
                                  : 'warning'
                            }
                            size="sm"
                          >
                            {flight.status || 'pending'}
                          </Badge>
                        </div>

                        <div
                          className="flex flex-wrap items-center justify-between gap-2 text-xs"
                          style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                        >
                          <span className="inline-flex flex-wrap items-center gap-1.5">
                            <span>
                              {flight.date ? formatShortDate(flight.date) : 'Date TBD'}
                              {flight.time ? ` · ${flight.time}` : ''}
                              {flight.terminal ? ` · T${flight.terminal}` : ''}
                              {flight.gate ? ` · Gate ${flight.gate}` : ''}
                            </span>
                            {refCode ? (
                              <span
                                className="rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold"
                                style={{
                                  borderColor: 'var(--token-semantic-colors-border-default)',
                                  backgroundColor: 'var(--token-semantic-colors-surface-raised)',
                                  color: 'var(--token-semantic-colors-text-primary)',
                                }}
                              >
                                {refCode}
                              </span>
                            ) : null}
                          </span>
                          <span
                            className="font-bold tabular-nums"
                            style={{
                              ...NUMERIC_STYLE,
                              color: 'var(--token-semantic-colors-text-primary)',
                            }}
                          >
                            {formatCurrency(flight.cost ?? 0, flight.currency || baseCurrency)}
                          </span>
                        </div>
                      </div>

                      {canEdit && flight._id ? (
                        <div
                          className="flex flex-wrap items-center gap-1.5 border-t pt-2.5"
                          style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                        >
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              void linkToItinerary({
                                date: flight.date,
                                time: flight.time,
                                title: `Flight ${flight.from || ''} → ${flight.to || ''}`.trim(),
                                category: 'transit',
                                location: flight.to,
                                bookingType: 'flight',
                                bookingId: flight._id,
                              })
                            }
                            leftIcon={<AppIcon name="calendar" size={13} />}
                          >
                            Show in itinerary
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              openLinkedExpense({
                                title: `Flight: ${flight.from || ''} → ${flight.to || ''}`.trim(),
                                amount: flight.cost,
                                category: 'transport',
                              })
                            }
                            leftIcon={<AppIcon name="receipt" size={13} />}
                          >
                            Link expense
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => openFlightModal(flight)}
                            leftIcon={<AppIcon name="pencil" size={13} />}
                          >
                            Edit
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            isLoading={deleteFlightMutation.isPending}
                            onClick={() =>
                              handleDeleteFlight(
                                flight._id!,
                                `${flight.from || ''} to ${flight.to || ''}`.trim() || 'flight',
                              )
                            }
                            leftIcon={<AppIcon name="trash-2" size={13} />}
                          >
                            Delete
                          </Button>
                        </div>
                      ) : null}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        ) : null}

        {/* Stays & Local Transport */}
        {showStays || showTransport ? (
          <div
            className={`grid grid-cols-1 gap-5 ${
              showStays && showTransport ? 'lg:grid-cols-2' : ''
            }`}
          >
            {/* Stays */}
            {showStays ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h3
                      className="text-sm font-bold"
                      style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                    >
                      Stays
                    </h3>
                    <Badge variant="neutral" size="sm">
                      {stays.length}
                    </Badge>
                  </div>
                  {canEdit ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => openStayModal()}
                      leftIcon={<AppIcon name="plus" size={14} />}
                    >
                      Add stay
                    </Button>
                  ) : null}
                </div>

                {stays.length === 0 ? (
                  <div
                    className="flex flex-col items-center justify-center gap-1.5 border border-dashed px-4 py-6 text-center"
                    style={{
                      borderRadius: 'var(--token-semantic-radii-control)',
                      borderColor: 'var(--token-semantic-colors-border-default)',
                      backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                    }}
                  >
                    <AppIcon
                      name="hotel"
                      size={18}
                      color="var(--token-semantic-colors-text-tertiary)"
                    />
                    <p
                      className="text-xs font-medium"
                      style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                    >
                      No accommodations saved yet.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {stays.map((stay, index) => {
                      const nights = getNightsCount(stay.checkIn, stay.checkOut);
                      return (
                        <article
                          key={stay._id || `${stay.hotelName}-${index}`}
                          className="space-y-2.5 border p-3.5 transition-colors hover:bg-surface-muted"
                          style={{
                            borderRadius: 'var(--token-semantic-radii-control)',
                            borderColor: 'var(--token-semantic-colors-border-subtle)',
                            backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                          }}
                        >
                          <div className="flex items-start justify-between gap-2.5">
                            <div className="flex min-w-0 items-start gap-2.5">
                              <span
                                className="grid h-10 w-10 shrink-0 place-items-center border"
                                style={{
                                  borderRadius: 'var(--token-semantic-radii-control)',
                                  borderColor: 'var(--token-semantic-colors-border-subtle)',
                                  backgroundColor: 'var(--token-semantic-colors-surface-raised)',
                                  color: 'var(--token-semantic-colors-interaction-primary-default)',
                                }}
                              >
                                <AppIcon name="hotel" size={16} />
                              </span>
                              <div className="min-w-0">
                                <p
                                  className="truncate text-sm font-bold"
                                  style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                                >
                                  {stay.hotelName || 'Accommodation'}
                                </p>
                                <p
                                  className="truncate text-xs"
                                  style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                                >
                                  {stay.checkIn ? formatShortDate(stay.checkIn) : 'Check-in TBD'} –{' '}
                                  {stay.checkOut ? formatShortDate(stay.checkOut) : 'Check-out TBD'}
                                  {nights ? ` · ${nights}n` : ''}
                                </p>
                              </div>
                            </div>

                            {typeof stay.cost === 'number' && stay.cost > 0 ? (
                              <span
                                className="shrink-0 text-xs font-bold tabular-nums"
                                style={{
                                  ...NUMERIC_STYLE,
                                  color: 'var(--token-semantic-colors-text-primary)',
                                }}
                              >
                                {formatCurrency(stay.cost, stay.currency || baseCurrency)}
                              </span>
                            ) : null}
                          </div>

                          {stay.address || stay.confirmationNo ? (
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              {stay.address ? (
                                <span
                                  className="truncate"
                                  style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                                >
                                  {stay.address}
                                </span>
                              ) : (
                                <span />
                              )}
                              {stay.confirmationNo ? (
                                <span
                                  className="shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold"
                                  style={{
                                    borderColor: 'var(--token-semantic-colors-border-default)',
                                    backgroundColor: 'var(--token-semantic-colors-surface-raised)',
                                    color: 'var(--token-semantic-colors-text-primary)',
                                  }}
                                >
                                  #{stay.confirmationNo}
                                </span>
                              ) : null}
                            </div>
                          ) : null}

                          {canEdit && stay._id ? (
                            <div
                              className="flex flex-wrap items-center gap-1.5 border-t pt-2"
                              style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                            >
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() =>
                                  void linkToItinerary({
                                    date: stay.checkIn,
                                    time: '15:00',
                                    title: `Hotel check-in · ${stay.hotelName || 'Stay'}`,
                                    category: 'stay',
                                    location: stay.address || stay.hotelName,
                                    bookingType: 'stay',
                                    bookingId: stay._id,
                                  })
                                }
                                leftIcon={<AppIcon name="calendar" size={13} />}
                              >
                                Show in itinerary
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                  openLinkedExpense({
                                    title: stay.hotelName || 'Hotel stay',
                                    amount: stay.cost,
                                    category: 'stay',
                                    stopId: stay.stopId,
                                  })
                                }
                                leftIcon={<AppIcon name="receipt" size={13} />}
                              >
                                Link expense
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => openStayModal(stay)}
                                leftIcon={<AppIcon name="pencil" size={13} />}
                              >
                                Edit
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                isLoading={deleteAccommodationMutation.isPending}
                                onClick={() =>
                                  handleDeleteStay(stay._id!, stay.hotelName || 'stay')
                                }
                                leftIcon={<AppIcon name="trash-2" size={13} />}
                              >
                                Delete
                              </Button>
                            </div>
                          ) : null}
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : null}

            {/* Local Transport */}
            {showTransport ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h3
                      className="text-sm font-bold"
                      style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                    >
                      Local Transport
                    </h3>
                    <Badge variant="neutral" size="sm">
                      {transports.length}
                    </Badge>
                  </div>
                  {canEdit ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => openTransportModal()}
                      leftIcon={<AppIcon name="plus" size={14} />}
                    >
                      Add transit
                    </Button>
                  ) : null}
                </div>

                {transports.length === 0 ? (
                  <div
                    className="flex flex-col items-center justify-center gap-1.5 border border-dashed px-4 py-6 text-center"
                    style={{
                      borderRadius: 'var(--token-semantic-radii-control)',
                      borderColor: 'var(--token-semantic-colors-border-default)',
                      backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                    }}
                  >
                    <AppIcon
                      name="car"
                      size={18}
                      color="var(--token-semantic-colors-text-tertiary)"
                    />
                    <p
                      className="text-xs font-medium"
                      style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                    >
                      No local transport added yet.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {transports.map((item, index) => (
                      <article
                        key={item._id || `${item.type}-${index}`}
                        className="space-y-2.5 border p-3.5 transition-colors hover:bg-surface-muted"
                        style={{
                          borderRadius: 'var(--token-semantic-radii-control)',
                          borderColor: 'var(--token-semantic-colors-border-subtle)',
                          backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                        }}
                      >
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="flex min-w-0 items-start gap-2.5">
                            <span
                              className="grid h-10 w-10 shrink-0 place-items-center border"
                              style={{
                                borderRadius: 'var(--token-semantic-radii-control)',
                                borderColor: 'var(--token-semantic-colors-border-subtle)',
                                backgroundColor: 'var(--token-semantic-colors-surface-raised)',
                                color: 'var(--token-semantic-colors-interaction-primary-default)',
                              }}
                            >
                              <AppIcon name={getTransportIcon(item.type)} size={16} />
                            </span>
                            <div className="min-w-0">
                              <p
                                className="truncate text-sm font-bold"
                                style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                              >
                                {item.from || 'Origin'} → {item.to || 'Destination'}
                              </p>
                              <p
                                className="truncate text-xs"
                                style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                              >
                                {[
                                  item.type,
                                  item.operator,
                                  item.date ? formatShortDate(item.date) : '',
                                  item.time || '',
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </p>
                            </div>
                          </div>

                          {typeof item.cost === 'number' && item.cost > 0 ? (
                            <span
                              className="shrink-0 text-xs font-bold tabular-nums"
                              style={{
                                ...NUMERIC_STYLE,
                                color: 'var(--token-semantic-colors-text-primary)',
                              }}
                            >
                              {formatCurrency(item.cost, item.currency || baseCurrency)}
                            </span>
                          ) : null}
                        </div>

                        {item.pnr ? (
                          <div>
                            <span
                              className="inline-block rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold"
                              style={{
                                borderColor: 'var(--token-semantic-colors-border-default)',
                                backgroundColor: 'var(--token-semantic-colors-surface-raised)',
                                color: 'var(--token-semantic-colors-text-primary)',
                              }}
                            >
                              PNR {item.pnr}
                            </span>
                          </div>
                        ) : null}

                        {canEdit && item._id ? (
                          <div
                            className="flex flex-wrap items-center gap-1.5 border-t pt-2"
                            style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                          >
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                void linkToItinerary({
                                  date: item.date,
                                  time: item.time,
                                  title: `${item.type}: ${item.from || ''} → ${item.to || ''}`.trim(),
                                  category: 'transit',
                                  location: item.to,
                                  bookingType: 'transport',
                                  bookingId: item._id,
                                })
                              }
                              leftIcon={<AppIcon name="calendar" size={13} />}
                            >
                              Show in itinerary
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                openLinkedExpense({
                                  title: `${item.type}: ${item.from || ''} → ${item.to || ''}`.trim(),
                                  amount: item.cost,
                                  category: 'transport',
                                })
                              }
                              leftIcon={<AppIcon name="receipt" size={13} />}
                            >
                              Link expense
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => openTransportModal(item)}
                              leftIcon={<AppIcon name="pencil" size={13} />}
                            >
                              Edit
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              isLoading={deleteTransportMutation.isPending}
                              onClick={() =>
                                handleDeleteTransport(
                                  item._id!,
                                  `${item.from || ''} to ${item.to || ''}`.trim() || 'transport',
                                )
                              }
                              leftIcon={<AppIcon name="trash-2" size={13} />}
                            >
                              Delete
                            </Button>
                          </div>
                        ) : null}
                      </article>
                    ))}
                  </div>
                )}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Flight Modal */}
      <Modal
        isOpen={flightModalOpen}
        onClose={() => setFlightModalOpen(false)}
        title={editingFlightId ? 'Edit flight' : 'Add flight'}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setFlightModalOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="plan-flight-form"
              variant="primary"
              size="sm"
              isLoading={addFlightMutation.isPending || updateFlightMutation.isPending}
            >
              Save flight
            </Button>
          </div>
        }
      >
        <form id="plan-flight-form" onSubmit={(e) => void handleSaveFlight(e)} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label
              className="flex flex-col gap-1.5 text-xs font-semibold"
              style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
            >
              Leg type
              <select
                value={flightDraft.type}
                onChange={(e) =>
                  setFlightDraft((prev) => ({
                    ...prev,
                    type: e.target.value as IFlightDetail['type'],
                  }))
                }
                className="w-full border px-3 py-2 font-medium"
                style={TOKEN_SELECT_STYLE}
              >
                <option value="departure">Departure</option>
                <option value="connecting">Connecting</option>
                <option value="return">Return</option>
              </select>
            </label>
            <label
              className="flex flex-col gap-1.5 text-xs font-semibold"
              style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
            >
              Status
              <select
                value={flightDraft.status}
                onChange={(e) =>
                  setFlightDraft((prev) => ({
                    ...prev,
                    status: e.target.value as NonNullable<IFlightDetail['status']>,
                  }))
                }
                className="w-full border px-3 py-2 font-medium"
                style={TOKEN_SELECT_STYLE}
              >
                <option value="confirmed">Confirmed</option>
                <option value="pending">Pending</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </label>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Airline"
              placeholder="e.g. Indigo"
              value={flightDraft.airline}
              onChangeText={(value) => setFlightDraft((p) => ({ ...p, airline: value }))}
            />
            <Input
              label="Flight number"
              placeholder="e.g. 6E 204"
              value={flightDraft.flightNo}
              onChangeText={(value) => setFlightDraft((p) => ({ ...p, flightNo: value }))}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="From"
              placeholder="Airport or city"
              value={flightDraft.from}
              onChangeText={(value) => setFlightDraft((p) => ({ ...p, from: value }))}
              required
            />
            <Input
              label="To"
              placeholder="Airport or city"
              value={flightDraft.to}
              onChangeText={(value) => setFlightDraft((p) => ({ ...p, to: value }))}
              required
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Date"
              type="date"
              value={flightDraft.date}
              onChangeText={(value) => setFlightDraft((p) => ({ ...p, date: value }))}
            />
            <Input
              label="Time"
              type="time"
              value={flightDraft.time}
              onChangeText={(value) => setFlightDraft((p) => ({ ...p, time: value }))}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Input
              label="Booking ref"
              value={flightDraft.bookingRef}
              onChangeText={(value) => setFlightDraft((p) => ({ ...p, bookingRef: value }))}
            />
            <Input
              label="Cost"
              type="number"
              min={0}
              step="0.01"
              value={flightDraft.cost}
              onChangeText={(value) => setFlightDraft((p) => ({ ...p, cost: value }))}
            />
            <Input
              label="Currency"
              maxLength={3}
              value={flightDraft.currency}
              onChangeText={(value) =>
                setFlightDraft((p) => ({ ...p, currency: value.toUpperCase() }))
              }
            />
          </div>
        </form>
      </Modal>

      {/* Accommodation Modal */}
      <Modal
        isOpen={stayModalOpen}
        onClose={() => setStayModalOpen(false)}
        title={editingStayId ? 'Edit stay' : 'Add stay'}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setStayModalOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="plan-stay-form"
              variant="primary"
              size="sm"
              isLoading={
                addAccommodationMutation.isPending ||
                updateAccommodationMutation.isPending
              }
            >
              Save stay
            </Button>
          </div>
        }
      >
        <form id="plan-stay-form" onSubmit={(e) => void handleSaveStay(e)} className="space-y-3">
          <Input
            label="Property name"
            placeholder="e.g. Zostel Manali"
            value={stayDraft.hotelName}
            onChangeText={(value) => setStayDraft((p) => ({ ...p, hotelName: value }))}
            required
          />
          <Input
            label="Address"
            placeholder="Street or neighborhood"
            value={stayDraft.address}
            onChangeText={(value) => setStayDraft((p) => ({ ...p, address: value }))}
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Check-in"
              type="date"
              value={stayDraft.checkIn}
              onChangeText={(value) => setStayDraft((p) => ({ ...p, checkIn: value }))}
            />
            <Input
              label="Check-out"
              type="date"
              min={stayDraft.checkIn || undefined}
              value={stayDraft.checkOut}
              onChangeText={(value) => setStayDraft((p) => ({ ...p, checkOut: value }))}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Input
              label="Confirmation #"
              value={stayDraft.confirmationNo}
              onChangeText={(value) =>
                setStayDraft((p) => ({ ...p, confirmationNo: value }))
              }
            />
            <Input
              label="Cost"
              type="number"
              min={0}
              step="0.01"
              value={stayDraft.cost}
              onChangeText={(value) => setStayDraft((p) => ({ ...p, cost: value }))}
            />
            <Input
              label="Currency"
              maxLength={3}
              value={stayDraft.currency}
              onChangeText={(value) =>
                setStayDraft((p) => ({ ...p, currency: value.toUpperCase() }))
              }
            />
          </div>
          <Input
            label="Contact / Notes"
            value={stayDraft.notes}
            onChangeText={(value) => setStayDraft((p) => ({ ...p, notes: value }))}
          />
        </form>
      </Modal>

      {/* Transport Modal */}
      <Modal
        isOpen={transportModalOpen}
        onClose={() => setTransportModalOpen(false)}
        title={editingTransportId ? 'Edit transport' : 'Add transport'}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setTransportModalOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="plan-transport-form"
              variant="primary"
              size="sm"
              isLoading={
                addTransportMutation.isPending || updateTransportMutation.isPending
              }
            >
              Save transport
            </Button>
          </div>
        }
      >
        <form
          id="plan-transport-form"
          onSubmit={(e) => void handleSaveTransport(e)}
          className="space-y-3"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label
              className="flex flex-col gap-1.5 text-xs font-semibold"
              style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
            >
              Mode
              <select
                value={transportDraft.type}
                onChange={(e) =>
                  setTransportDraft((p) => ({
                    ...p,
                    type: e.target.value as (typeof TRANSPORT_TYPES)[number]['value'],
                  }))
                }
                className="w-full border px-3 py-2 font-medium"
                style={TOKEN_SELECT_STYLE}
              >
                {TRANSPORT_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            <Input
              label="Operator"
              placeholder="e.g. IRCTC / RedBus"
              value={transportDraft.operator}
              onChangeText={(value) => setTransportDraft((p) => ({ ...p, operator: value }))}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="From"
              value={transportDraft.from}
              onChangeText={(value) => setTransportDraft((p) => ({ ...p, from: value }))}
              required
            />
            <Input
              label="To"
              value={transportDraft.to}
              onChangeText={(value) => setTransportDraft((p) => ({ ...p, to: value }))}
              required
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Date"
              type="date"
              value={transportDraft.date}
              onChangeText={(value) => setTransportDraft((p) => ({ ...p, date: value }))}
            />
            <Input
              label="Time"
              type="time"
              value={transportDraft.time}
              onChangeText={(value) => setTransportDraft((p) => ({ ...p, time: value }))}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Input
              label="PNR / Ref"
              value={transportDraft.pnr}
              onChangeText={(value) => setTransportDraft((p) => ({ ...p, pnr: value }))}
            />
            <Input
              label="Cost"
              type="number"
              min={0}
              step="0.01"
              value={transportDraft.cost}
              onChangeText={(value) => setTransportDraft((p) => ({ ...p, cost: value }))}
            />
            <Input
              label="Currency"
              maxLength={3}
              value={transportDraft.currency}
              onChangeText={(value) =>
                setTransportDraft((p) => ({ ...p, currency: value.toUpperCase() }))
              }
            />
          </div>
        </form>
      </Modal>
    </section>
  );
}
// 'use client';

// import React, { useState } from 'react';
// import {
//   useAddAccommodation,
//   useAddFlight,
//   useAddTransport,
//   useDeleteAccommodation,
//   useDeleteFlight,
//   useDeleteTransport,
//   useUpcomingFlights,
//   useUpdateAccommodation,
//   useUpdateFlight,
//   useUpdateTransport,
// } from '@/hooks/useTravelPlan';
// import { formatCurrency, formatShortDate } from '@/lib/formatters';
// import { showConfirmDialog } from '@/stores/dialog.store';
// import { showToast } from '@/stores/toast.store';
// import type {
//   IAccommodationDetail,
//   IFlightDetail,
//   ITransportDetail,
//   ITravelPlan,
// } from '@/types/travelPlan.types';
// import { AppIcon } from '@/design-system/components/AppIcon';
// import { Badge } from '@/design-system/components/Badge';
// import { Button } from '@/design-system/components/Button';
// import { GlassCard } from '@/design-system/components/GlassCard';
// import { Input } from '@/design-system/components/Input';
// import { Modal } from '@/design-system/components/Modal';
// import { Typography } from '@/design-system/components/Typography';

// interface TravelPlanLogisticsSectionsProps {
//   tripId: string;
//   baseCurrency: string;
//   plan: ITravelPlan;
//   canEdit: boolean;
// }

// const TRANSPORT_TYPES: Array<{
//   value: 'train' | 'bus' | 'taxi' | 'ferry' | 'cab' | 'car rental' | 'other';
//   label: string;
// }> = [
//   { value: 'train', label: 'Train' },
//   { value: 'bus', label: 'Bus' },
//   { value: 'taxi', label: 'Taxi' },
//   { value: 'cab', label: 'Cab' },
//   { value: 'ferry', label: 'Ferry' },
//   { value: 'car rental', label: 'Car rental' },
//   { value: 'other', label: 'Other' },
// ];

// export function TravelPlanLogisticsSections({
//   tripId,
//   baseCurrency,
//   plan,
//   canEdit,
// }: TravelPlanLogisticsSectionsProps) {
//   const { data: upcomingFlights = [] } = useUpcomingFlights(tripId);
//   const addFlightMutation = useAddFlight(tripId);
//   const updateFlightMutation = useUpdateFlight(tripId);
//   const deleteFlightMutation = useDeleteFlight(tripId);

//   const addAccommodationMutation = useAddAccommodation(tripId);
//   const updateAccommodationMutation = useUpdateAccommodation(tripId);
//   const deleteAccommodationMutation = useDeleteAccommodation(tripId);

//   const addTransportMutation = useAddTransport(tripId);
//   const updateTransportMutation = useUpdateTransport(tripId);
//   const deleteTransportMutation = useDeleteTransport(tripId);

//   // Flight modal state
//   const [flightModalOpen, setFlightModalOpen] = useState(false);
//   const [editingFlightId, setEditingFlightId] = useState<string | null>(null);
//   const [flightDraft, setFlightDraft] = useState({
//     type: 'departure' as IFlightDetail['type'],
//     airline: '',
//     flightNo: '',
//     from: '',
//     to: '',
//     date: '',
//     time: '',
//     duration: '',
//     terminal: '',
//     gate: '',
//     bookingRef: '',
//     cost: '0',
//     currency: baseCurrency,
//     status: 'pending' as NonNullable<IFlightDetail['status']>,
//   });

//   // Accommodation modal state
//   const [stayModalOpen, setStayModalOpen] = useState(false);
//   const [editingStayId, setEditingStayId] = useState<string | null>(null);
//   const [stayDraft, setStayDraft] = useState({
//     hotelName: '',
//     address: '',
//     checkIn: '',
//     checkOut: '',
//     confirmationNo: '',
//     contact: '',
//     cost: '0',
//     currency: baseCurrency,
//     notes: '',
//   });

//   // Transport modal state
//   const [transportModalOpen, setTransportModalOpen] = useState(false);
//   const [editingTransportId, setEditingTransportId] = useState<string | null>(null);
//   const [transportDraft, setTransportDraft] = useState({
//     type: 'train' as (typeof TRANSPORT_TYPES)[number]['value'],
//     operator: '',
//     pnr: '',
//     from: '',
//     to: '',
//     date: '',
//     time: '',
//     duration: '',
//     bookingRef: '',
//     cost: '0',
//     currency: baseCurrency,
//     notes: '',
//   });

//   const openFlightModal = (flight?: IFlightDetail) => {
//     setEditingFlightId(flight?._id ?? null);
//     setFlightDraft({
//       type: flight?.type ?? 'departure',
//       airline: flight?.airline ?? '',
//       flightNo: flight?.flightNo ?? '',
//       from: flight?.from ?? '',
//       to: flight?.to ?? '',
//       date: flight?.date ? flight.date.slice(0, 10) : '',
//       time: flight?.time ?? '',
//       duration: flight?.duration ?? '',
//       terminal: flight?.terminal ?? '',
//       gate: flight?.gate ?? '',
//       bookingRef: flight?.bookingRef ?? flight?.confirmationNo ?? '',
//       cost: String(flight?.cost ?? 0),
//       currency: flight?.currency ?? baseCurrency,
//       status: flight?.status ?? 'pending',
//     });
//     setFlightModalOpen(true);
//   };

//   const openStayModal = (stay?: IAccommodationDetail) => {
//     setEditingStayId(stay?._id ?? null);
//     setStayDraft({
//       hotelName: stay?.hotelName ?? '',
//       address: stay?.address ?? '',
//       checkIn: stay?.checkIn ? stay.checkIn.slice(0, 10) : '',
//       checkOut: stay?.checkOut ? stay.checkOut.slice(0, 10) : '',
//       confirmationNo: stay?.confirmationNo ?? '',
//       contact: stay?.contact ?? '',
//       cost: String(stay?.cost ?? 0),
//       currency: stay?.currency ?? baseCurrency,
//       notes: stay?.notes ?? '',
//     });
//     setStayModalOpen(true);
//   };

//   const openTransportModal = (item?: ITransportDetail) => {
//     setEditingTransportId(item?._id ?? null);
//     const normalizedType =
//       item?.type === 'car-rental'
//         ? 'car rental'
//         : TRANSPORT_TYPES.some((t) => t.value === item?.type)
//           ? (item?.type as (typeof TRANSPORT_TYPES)[number]['value'])
//           : 'other';
//     setTransportDraft({
//       type: normalizedType,
//       operator: item?.operator ?? '',
//       pnr: item?.pnr ?? '',
//       from: item?.from ?? '',
//       to: item?.to ?? '',
//       date: item?.date ? item.date.slice(0, 10) : '',
//       time: item?.time ?? '',
//       duration: item?.duration ?? '',
//       bookingRef: item?.bookingRef ?? '',
//       cost: String(item?.cost ?? 0),
//       currency: item?.currency ?? baseCurrency,
//       notes: item?.notes ?? '',
//     });
//     setTransportModalOpen(true);
//   };

//   const handleSaveFlight = async (e: React.FormEvent) => {
//     e.preventDefault();
//     const payload = {
//       type: flightDraft.type,
//       airline: flightDraft.airline.trim(),
//       flightNo: flightDraft.flightNo.trim(),
//       from: flightDraft.from.trim(),
//       to: flightDraft.to.trim(),
//       ...(flightDraft.date ? { date: flightDraft.date } : {}),
//       time: flightDraft.time.trim(),
//       ...(flightDraft.duration.trim() ? { duration: flightDraft.duration.trim() } : {}),
//       ...(flightDraft.terminal.trim() ? { terminal: flightDraft.terminal.trim() } : {}),
//       ...(flightDraft.gate.trim() ? { gate: flightDraft.gate.trim() } : {}),
//       ...(flightDraft.bookingRef.trim()
//         ? { bookingRef: flightDraft.bookingRef.trim() }
//         : {}),
//       cost: Math.max(0, Number(flightDraft.cost) || 0),
//       currency: (flightDraft.currency || baseCurrency).trim().toUpperCase().slice(0, 3),
//       status: flightDraft.status,
//     };

//     try {
//       if (editingFlightId) {
//         await updateFlightMutation.mutateAsync({
//           flightId: editingFlightId,
//           data: payload,
//         });
//         showToast.success('Flight updated', 'Flight details saved.');
//       } else {
//         await addFlightMutation.mutateAsync(payload);
//         showToast.success('Flight added', 'Flight added to your trip plan.');
//       }
//       setFlightModalOpen(false);
//     } catch (err) {
//       showToast.fromError(err, 'Could not save flight');
//     }
//   };

//   const handleDeleteFlight = (flightId: string, label: string) => {
//     showConfirmDialog({
//       title: 'Delete flight',
//       message: `Remove ${label} from saved flights?`,
//       confirmLabel: 'Delete',
//       destructive: true,
//       onConfirm: () => {
//         void deleteFlightMutation
//           .mutateAsync(flightId)
//           .then(() => showToast.success('Flight removed'))
//           .catch((err) => showToast.fromError(err, 'Could not delete flight'));
//       },
//     });
//   };

//   const handleSaveStay = async (e: React.FormEvent) => {
//     e.preventDefault();
//     if (
//       stayDraft.checkIn &&
//       stayDraft.checkOut &&
//       stayDraft.checkOut < stayDraft.checkIn
//     ) {
//       showToast.error(
//         'Invalid dates',
//         'Check-out date must be after or equal to check-in date.',
//       );
//       return;
//     }

//     const payload = {
//       hotelName: stayDraft.hotelName.trim(),
//       address: stayDraft.address.trim(),
//       ...(stayDraft.checkIn ? { checkIn: stayDraft.checkIn } : {}),
//       ...(stayDraft.checkOut ? { checkOut: stayDraft.checkOut } : {}),
//       confirmationNo: stayDraft.confirmationNo.trim(),
//       contact: stayDraft.contact.trim(),
//       cost: Math.max(0, Number(stayDraft.cost) || 0),
//       currency: (stayDraft.currency || baseCurrency).trim().toUpperCase().slice(0, 3),
//       notes: stayDraft.notes.trim(),
//     };

//     try {
//       if (editingStayId) {
//         await updateAccommodationMutation.mutateAsync({
//           accommodationId: editingStayId,
//           data: payload,
//         });
//         showToast.success('Stay updated', 'Accommodation details saved.');
//       } else {
//         await addAccommodationMutation.mutateAsync(payload);
//         showToast.success('Stay added', 'Accommodation added to plan.');
//       }
//       setStayModalOpen(false);
//     } catch (err) {
//       showToast.fromError(err, 'Could not save stay');
//     }
//   };

//   const handleDeleteStay = (accommodationId: string, label: string) => {
//     showConfirmDialog({
//       title: 'Delete stay',
//       message: `Remove ${label} from accommodations?`,
//       confirmLabel: 'Delete',
//       destructive: true,
//       onConfirm: () => {
//         void deleteAccommodationMutation
//           .mutateAsync(accommodationId)
//           .then(() => showToast.success('Stay removed'))
//           .catch((err) => showToast.fromError(err, 'Could not delete stay'));
//       },
//     });
//   };

//   const handleSaveTransport = async (e: React.FormEvent) => {
//     e.preventDefault();
//     const payload = {
//       type: transportDraft.type,
//       operator: transportDraft.operator.trim(),
//       pnr: transportDraft.pnr.trim(),
//       from: transportDraft.from.trim(),
//       to: transportDraft.to.trim(),
//       ...(transportDraft.date ? { date: transportDraft.date } : {}),
//       time: transportDraft.time.trim(),
//       ...(transportDraft.duration.trim()
//         ? { duration: transportDraft.duration.trim() }
//         : {}),
//       ...(transportDraft.bookingRef.trim()
//         ? { bookingRef: transportDraft.bookingRef.trim() }
//         : {}),
//       cost: Math.max(0, Number(transportDraft.cost) || 0),
//       currency: (transportDraft.currency || baseCurrency).trim().toUpperCase().slice(0, 3),
//       notes: transportDraft.notes.trim(),
//     };

//     try {
//       if (editingTransportId) {
//         await updateTransportMutation.mutateAsync({
//           transportId: editingTransportId,
//           data: payload,
//         });
//         showToast.success('Transport updated', 'Transit leg saved.');
//       } else {
//         await addTransportMutation.mutateAsync(payload);
//         showToast.success('Transport added', 'Transit leg added to plan.');
//       }
//       setTransportModalOpen(false);
//     } catch (err) {
//       showToast.fromError(err, 'Could not save transport');
//     }
//   };

//   const handleDeleteTransport = (transportId: string, label: string) => {
//     showConfirmDialog({
//       title: 'Delete transport leg',
//       message: `Remove ${label} from local transport?`,
//       confirmLabel: 'Delete',
//       destructive: true,
//       onConfirm: () => {
//         void deleteTransportMutation
//           .mutateAsync(transportId)
//           .then(() => showToast.success('Transport removed'))
//           .catch((err) => showToast.fromError(err, 'Could not delete transport'));
//       },
//     });
//   };

//   const flights = plan.flightDetails ?? [];
//   const stays = plan.accommodationDetails ?? [];
//   const transports = plan.transportDetails ?? [];

//   return (
//     <div className="space-y-4">
//       {/* Upcoming flights banner */}
//       {upcomingFlights.length > 0 ? (
//         <GlassCard padding="sm" className="flex flex-wrap items-center justify-between gap-2">
//           <div className="flex items-center gap-2 text-xs">
//             <AppIcon
//               name="plane"
//               size={15}
//               color="var(--token-semantic-colors-interaction-primary-default)"
//             />
//             <span
//               className="font-semibold"
//               style={{ color: 'var(--token-semantic-colors-text-primary)' }}
//             >
//               Next flight: {upcomingFlights[0].from || 'Origin'} →{' '}
//               {upcomingFlights[0].to || 'Destination'}
//             </span>
//             <span style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
//               {upcomingFlights[0].date ? formatShortDate(upcomingFlights[0].date) : ''}{' '}
//               {upcomingFlights[0].time ? `at ${upcomingFlights[0].time}` : ''}
//             </span>
//           </div>
//           <Badge
//             variant="info"
//             label={`${upcomingFlights.length} upcoming`}
//           />
//         </GlassCard>
//       ) : null}

//       {/* Flights section */}
//       <GlassCard padding="md" className="space-y-3">
//         <div className="flex flex-wrap items-center justify-between gap-2">
//           <div>
//             <Typography variant="subtitle" weight="bold" color="textPrimary">
//               Flights ({flights.length})
//             </Typography>
//             <Typography variant="caption" color="textSecondary">
//               Departures, connections &amp; return bookings
//             </Typography>
//           </div>
//           {canEdit ? (
//             <Button
//               variant="primary"
//               size="sm"
//               onClick={() => openFlightModal()}
//               leftIcon={<AppIcon name="plus" size={14} />}
//             >
//               Add flight
//             </Button>
//           ) : null}
//         </div>

//         {flights.length === 0 ? (
//           <p
//             className="rounded-xl border border-dashed px-4 py-6 text-center text-sm"
//             style={{
//               borderColor: 'var(--token-semantic-colors-border-subtle)',
//               color: 'var(--token-semantic-colors-text-tertiary)',
//             }}
//           >
//             No flights added yet.
//           </p>
//         ) : (
//           <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
//             {flights.map((flight, index) => (
//               <article
//                 key={flight._id || `${flight.flightNo}-${index}`}
//                 className="space-y-2 rounded-2xl border p-4"
//                 style={{
//                   borderColor: 'var(--token-semantic-colors-border-subtle)',
//                   backgroundColor: 'var(--token-semantic-colors-surface-background)',
//                 }}
//               >
//                 <div className="flex items-start justify-between gap-2">
//                   <div>
//                     <p
//                       className="text-sm font-bold"
//                       style={{ color: 'var(--token-semantic-colors-text-primary)' }}
//                     >
//                       {flight.from || 'Origin'} → {flight.to || 'Destination'}
//                     </p>
//                     <p
//                       className="text-xs"
//                       style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
//                     >
//                       {[flight.airline, flight.flightNo, flight.type]
//                         .filter(Boolean)
//                         .join(' · ')}
//                     </p>
//                   </div>
//                   <Badge
//                     variant={
//                       flight.status === 'confirmed'
//                         ? 'success'
//                         : flight.status === 'cancelled'
//                           ? 'danger'
//                           : 'warning'
//                     }
//                     label={flight.status || 'pending'}
//                   />
//                 </div>
//                 <div
//                   className="flex flex-wrap items-center justify-between gap-2 text-xs"
//                   style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
//                 >
//                   <span>
//                     {flight.date ? formatShortDate(flight.date) : 'Date TBD'}
//                     {flight.time ? ` · ${flight.time}` : ''}
//                     {flight.terminal ? ` · T${flight.terminal}` : ''}
//                   </span>
//                   <span className="font-semibold">
//                     {formatCurrency(flight.cost ?? 0, flight.currency || baseCurrency)}
//                   </span>
//                 </div>
//                 {canEdit && flight._id ? (
//                   <div className="flex gap-2 border-t pt-2" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
//                     <Button
//                       variant="ghost"
//                       size="sm"
//                       onClick={() => openFlightModal(flight)}
//                       leftIcon={<AppIcon name="pencil" size={13} />}
//                     >
//                       Edit
//                     </Button>
//                     <Button
//                       variant="ghost"
//                       size="sm"
//                       loading={deleteFlightMutation.isPending}
//                       onClick={() =>
//                         handleDeleteFlight(
//                           flight._id!,
//                           `${flight.from || ''} to ${flight.to || ''}`.trim() || 'flight',
//                         )
//                       }
//                       leftIcon={<AppIcon name="trash-2" size={13} />}
//                     >
//                       Delete
//                     </Button>
//                   </div>
//                 ) : null}
//               </article>
//             ))}
//           </div>
//         )}
//       </GlassCard>

//       {/* Stays & Transport grid */}
//       <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
//         {/* Accommodations */}
//         <GlassCard padding="md" className="space-y-3">
//           <div className="flex flex-wrap items-center justify-between gap-2">
//             <div>
//               <Typography variant="subtitle" weight="bold" color="textPrimary">
//                 Stays ({stays.length})
//               </Typography>
//               <Typography variant="caption" color="textSecondary">
//                 Hotels, rentals &amp; check-in details
//               </Typography>
//             </div>
//             {canEdit ? (
//               <Button
//                 variant="outline"
//                 size="sm"
//                 onClick={() => openStayModal()}
//                 leftIcon={<AppIcon name="plus" size={14} />}
//               >
//                 Add stay
//               </Button>
//             ) : null}
//           </div>

//           {stays.length === 0 ? (
//             <p
//               className="rounded-xl border border-dashed px-4 py-6 text-center text-sm"
//               style={{
//                 borderColor: 'var(--token-semantic-colors-border-subtle)',
//                 color: 'var(--token-semantic-colors-text-tertiary)',
//               }}
//             >
//               No accommodations saved yet.
//             </p>
//           ) : (
//             <div className="space-y-2.5">
//               {stays.map((stay, index) => (
//                 <article
//                   key={stay._id || `${stay.hotelName}-${index}`}
//                   className="space-y-2 rounded-2xl border p-3.5"
//                   style={{
//                     borderColor: 'var(--token-semantic-colors-border-subtle)',
//                     backgroundColor: 'var(--token-semantic-colors-surface-background)',
//                   }}
//                 >
//                   <div className="flex items-start justify-between gap-2">
//                     <div className="min-w-0">
//                       <p
//                         className="truncate text-sm font-bold"
//                         style={{ color: 'var(--token-semantic-colors-text-primary)' }}
//                       >
//                         {stay.hotelName || 'Accommodation'}
//                       </p>
//                       <p
//                         className="truncate text-xs"
//                         style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
//                       >
//                         {stay.checkIn ? formatShortDate(stay.checkIn) : 'Check-in TBD'} –{' '}
//                         {stay.checkOut ? formatShortDate(stay.checkOut) : 'Check-out TBD'}
//                       </p>
//                     </div>
//                     {typeof stay.cost === 'number' && stay.cost > 0 ? (
//                       <span className="shrink-0 text-xs font-bold">
//                         {formatCurrency(stay.cost, stay.currency || baseCurrency)}
//                       </span>
//                     ) : null}
//                   </div>
//                   {stay.address ? (
//                     <p
//                       className="truncate text-xs"
//                       style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
//                     >
//                       {stay.address}
//                     </p>
//                   ) : null}
//                   {canEdit && stay._id ? (
//                     <div className="flex gap-2 border-t pt-2" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
//                       <Button
//                         variant="ghost"
//                         size="sm"
//                         onClick={() => openStayModal(stay)}
//                         leftIcon={<AppIcon name="pencil" size={13} />}
//                       >
//                         Edit
//                       </Button>
//                       <Button
//                         variant="ghost"
//                         size="sm"
//                         loading={deleteAccommodationMutation.isPending}
//                         onClick={() =>
//                           handleDeleteStay(stay._id!, stay.hotelName || 'stay')
//                         }
//                         leftIcon={<AppIcon name="trash-2" size={13} />}
//                       >
//                         Delete
//                       </Button>
//                     </div>
//                   ) : null}
//                 </article>
//               ))}
//             </div>
//           )}
//         </GlassCard>

//         {/* Transport */}
//         <GlassCard padding="md" className="space-y-3">
//           <div className="flex flex-wrap items-center justify-between gap-2">
//             <div>
//               <Typography variant="subtitle" weight="bold" color="textPrimary">
//                 Local Transport ({transports.length})
//               </Typography>
//               <Typography variant="caption" color="textSecondary">
//                 Trains, buses, car rentals &amp; transfers
//               </Typography>
//             </div>
//             {canEdit ? (
//               <Button
//                 variant="outline"
//                 size="sm"
//                 onClick={() => openTransportModal()}
//                 leftIcon={<AppIcon name="plus" size={14} />}
//               >
//                 Add transit
//               </Button>
//             ) : null}
//           </div>

//           {transports.length === 0 ? (
//             <p
//               className="rounded-xl border border-dashed px-4 py-6 text-center text-sm"
//               style={{
//                 borderColor: 'var(--token-semantic-colors-border-subtle)',
//                 color: 'var(--token-semantic-colors-text-tertiary)',
//               }}
//             >
//               No local transport added yet.
//             </p>
//           ) : (
//             <div className="space-y-2.5">
//               {transports.map((item, index) => (
//                 <article
//                   key={item._id || `${item.type}-${index}`}
//                   className="space-y-2 rounded-2xl border p-3.5"
//                   style={{
//                     borderColor: 'var(--token-semantic-colors-border-subtle)',
//                     backgroundColor: 'var(--token-semantic-colors-surface-background)',
//                   }}
//                 >
//                   <div className="flex items-start justify-between gap-2">
//                     <div className="min-w-0">
//                       <p
//                         className="truncate text-sm font-bold"
//                         style={{ color: 'var(--token-semantic-colors-text-primary)' }}
//                       >
//                         {item.from || 'Origin'} → {item.to || 'Destination'}
//                       </p>
//                       <p
//                         className="truncate text-xs"
//                         style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
//                       >
//                         {[item.type, item.operator, item.pnr ? `PNR ${item.pnr}` : '']
//                           .filter(Boolean)
//                           .join(' · ')}
//                       </p>
//                     </div>
//                     {typeof item.cost === 'number' && item.cost > 0 ? (
//                       <span className="shrink-0 text-xs font-bold">
//                         {formatCurrency(item.cost, item.currency || baseCurrency)}
//                       </span>
//                     ) : null}
//                   </div>
//                   {canEdit && item._id ? (
//                     <div className="flex gap-2 border-t pt-2" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
//                       <Button
//                         variant="ghost"
//                         size="sm"
//                         onClick={() => openTransportModal(item)}
//                         leftIcon={<AppIcon name="pencil" size={13} />}
//                       >
//                         Edit
//                       </Button>
//                       <Button
//                         variant="ghost"
//                         size="sm"
//                         loading={deleteTransportMutation.isPending}
//                         onClick={() =>
//                           handleDeleteTransport(
//                             item._id!,
//                             `${item.from || ''} to ${item.to || ''}`.trim() || 'transport',
//                           )
//                         }
//                         leftIcon={<AppIcon name="trash-2" size={13} />}
//                       >
//                         Delete
//                       </Button>
//                     </div>
//                   ) : null}
//                 </article>
//               ))}
//             </div>
//           )}
//         </GlassCard>
//       </div>

//       {/* Flight Modal */}
//       <Modal
//         isOpen={flightModalOpen}
//         onClose={() => setFlightModalOpen(false)}
//         title={editingFlightId ? 'Edit flight' : 'Add flight'}
//         footer={
//           <>
//             <Button variant="outline" size="sm" onClick={() => setFlightModalOpen(false)}>
//               Cancel
//             </Button>
//             <Button
//               type="submit"
//               form="plan-flight-form"
//               variant="primary"
//               size="sm"
//               loading={addFlightMutation.isPending || updateFlightMutation.isPending}
//             >
//               Save flight
//             </Button>
//           </>
//         }
//       >
//         <form id="plan-flight-form" onSubmit={(e) => void handleSaveFlight(e)} className="space-y-3">
//           <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
//             <label
//               className="flex flex-col gap-1.5 text-sm font-semibold"
//               style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
//             >
//               Leg type
//               <select
//                 value={flightDraft.type}
//                 onChange={(e) =>
//                   setFlightDraft((prev) => ({
//                     ...prev,
//                     type: e.target.value as IFlightDetail['type'],
//                   }))
//                 }
//                 className="min-h-11 rounded-xl border bg-transparent px-3 text-sm"
//                 style={{
//                   borderColor: 'var(--token-semantic-colors-border-default)',
//                   color: 'var(--token-semantic-colors-text-primary)',
//                 }}
//               >
//                 <option value="departure">Departure</option>
//                 <option value="connecting">Connecting</option>
//                 <option value="return">Return</option>
//               </select>
//             </label>
//             <label
//               className="flex flex-col gap-1.5 text-sm font-semibold"
//               style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
//             >
//               Status
//               <select
//                 value={flightDraft.status}
//                 onChange={(e) =>
//                   setFlightDraft((prev) => ({
//                     ...prev,
//                     status: e.target.value as NonNullable<IFlightDetail['status']>,
//                   }))
//                 }
//                 className="min-h-11 rounded-xl border bg-transparent px-3 text-sm"
//                 style={{
//                   borderColor: 'var(--token-semantic-colors-border-default)',
//                   color: 'var(--token-semantic-colors-text-primary)',
//                 }}
//               >
//                 <option value="confirmed">Confirmed</option>
//                 <option value="pending">Pending</option>
//                 <option value="cancelled">Cancelled</option>
//               </select>
//             </label>
//           </div>
//           <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
//             <Input
//               label="Airline"
//               placeholder="e.g. Indigo"
//               value={flightDraft.airline}
//               onChangeText={(value) => setFlightDraft((p) => ({ ...p, airline: value }))}
//             />
//             <Input
//               label="Flight number"
//               placeholder="e.g. 6E 204"
//               value={flightDraft.flightNo}
//               onChangeText={(value) => setFlightDraft((p) => ({ ...p, flightNo: value }))}
//             />
//           </div>
//           <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
//             <Input
//               label="From"
//               placeholder="Airport or city"
//               value={flightDraft.from}
//               onChangeText={(value) => setFlightDraft((p) => ({ ...p, from: value }))}
//               required
//             />
//             <Input
//               label="To"
//               placeholder="Airport or city"
//               value={flightDraft.to}
//               onChangeText={(value) => setFlightDraft((p) => ({ ...p, to: value }))}
//               required
//             />
//           </div>
//           <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
//             <Input
//               label="Date"
//               type="date"
//               value={flightDraft.date}
//               onChangeText={(value) => setFlightDraft((p) => ({ ...p, date: value }))}
//             />
//             <Input
//               label="Time"
//               type="time"
//               value={flightDraft.time}
//               onChangeText={(value) => setFlightDraft((p) => ({ ...p, time: value }))}
//             />
//           </div>
//           <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
//             <Input
//               label="Booking ref"
//               value={flightDraft.bookingRef}
//               onChangeText={(value) => setFlightDraft((p) => ({ ...p, bookingRef: value }))}
//             />
//             <Input
//               label="Cost"
//               type="number"
//               min={0}
//               step="0.01"
//               value={flightDraft.cost}
//               onChangeText={(value) => setFlightDraft((p) => ({ ...p, cost: value }))}
//             />
//             <Input
//               label="Currency"
//               maxLength={3}
//               value={flightDraft.currency}
//               onChangeText={(value) =>
//                 setFlightDraft((p) => ({ ...p, currency: value.toUpperCase() }))
//               }
//             />
//           </div>
//         </form>
//       </Modal>

//       {/* Accommodation Modal */}
//       <Modal
//         isOpen={stayModalOpen}
//         onClose={() => setStayModalOpen(false)}
//         title={editingStayId ? 'Edit stay' : 'Add stay'}
//         footer={
//           <>
//             <Button variant="outline" size="sm" onClick={() => setStayModalOpen(false)}>
//               Cancel
//             </Button>
//             <Button
//               type="submit"
//               form="plan-stay-form"
//               variant="primary"
//               size="sm"
//               loading={
//                 addAccommodationMutation.isPending ||
//                 updateAccommodationMutation.isPending
//               }
//             >
//               Save stay
//             </Button>
//           </>
//         }
//       >
//         <form id="plan-stay-form" onSubmit={(e) => void handleSaveStay(e)} className="space-y-3">
//           <Input
//             label="Property name"
//             placeholder="e.g. Zostel Manali"
//             value={stayDraft.hotelName}
//             onChangeText={(value) => setStayDraft((p) => ({ ...p, hotelName: value }))}
//             required
//           />
//           <Input
//             label="Address"
//             placeholder="Street or neighborhood"
//             value={stayDraft.address}
//             onChangeText={(value) => setStayDraft((p) => ({ ...p, address: value }))}
//           />
//           <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
//             <Input
//               label="Check-in"
//               type="date"
//               value={stayDraft.checkIn}
//               onChangeText={(value) => setStayDraft((p) => ({ ...p, checkIn: value }))}
//             />
//             <Input
//               label="Check-out"
//               type="date"
//               value={stayDraft.checkOut}
//               onChangeText={(value) => setStayDraft((p) => ({ ...p, checkOut: value }))}
//             />
//           </div>
//           <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
//             <Input
//               label="Confirmation #"
//               value={stayDraft.confirmationNo}
//               onChangeText={(value) =>
//                 setStayDraft((p) => ({ ...p, confirmationNo: value }))
//               }
//             />
//             <Input
//               label="Cost"
//               type="number"
//               min={0}
//               step="0.01"
//               value={stayDraft.cost}
//               onChangeText={(value) => setStayDraft((p) => ({ ...p, cost: value }))}
//             />
//             <Input
//               label="Currency"
//               maxLength={3}
//               value={stayDraft.currency}
//               onChangeText={(value) =>
//                 setStayDraft((p) => ({ ...p, currency: value.toUpperCase() }))
//               }
//             />
//           </div>
//           <Input
//             label="Contact / Notes"
//             value={stayDraft.notes}
//             onChangeText={(value) => setStayDraft((p) => ({ ...p, notes: value }))}
//           />
//         </form>
//       </Modal>

//       {/* Transport Modal */}
//       <Modal
//         isOpen={transportModalOpen}
//         onClose={() => setTransportModalOpen(false)}
//         title={editingTransportId ? 'Edit transport' : 'Add transport'}
//         footer={
//           <>
//             <Button variant="outline" size="sm" onClick={() => setTransportModalOpen(false)}>
//               Cancel
//             </Button>
//             <Button
//               type="submit"
//               form="plan-transport-form"
//               variant="primary"
//               size="sm"
//               loading={
//                 addTransportMutation.isPending || updateTransportMutation.isPending
//               }
//             >
//               Save transport
//             </Button>
//           </>
//         }
//       >
//         <form
//           id="plan-transport-form"
//           onSubmit={(e) => void handleSaveTransport(e)}
//           className="space-y-3"
//         >
//           <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
//             <label
//               className="flex flex-col gap-1.5 text-sm font-semibold"
//               style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
//             >
//               Mode
//               <select
//                 value={transportDraft.type}
//                 onChange={(e) =>
//                   setTransportDraft((p) => ({
//                     ...p,
//                     type: e.target.value as (typeof TRANSPORT_TYPES)[number]['value'],
//                   }))
//                 }
//                 className="min-h-11 rounded-xl border bg-transparent px-3 text-sm"
//                 style={{
//                   borderColor: 'var(--token-semantic-colors-border-default)',
//                   color: 'var(--token-semantic-colors-text-primary)',
//                 }}
//               >
//                 {TRANSPORT_TYPES.map((t) => (
//                   <option key={t.value} value={t.value}>
//                     {t.label}
//                   </option>
//                 ))}
//               </select>
//             </label>
//             <Input
//               label="Operator"
//               placeholder="e.g. IRCTC / RedBus"
//               value={transportDraft.operator}
//               onChangeText={(value) => setTransportDraft((p) => ({ ...p, operator: value }))}
//             />
//           </div>
//           <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
//             <Input
//               label="From"
//               value={transportDraft.from}
//               onChangeText={(value) => setTransportDraft((p) => ({ ...p, from: value }))}
//               required
//             />
//             <Input
//               label="To"
//               value={transportDraft.to}
//               onChangeText={(value) => setTransportDraft((p) => ({ ...p, to: value }))}
//               required
//             />
//           </div>
//           <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
//             <Input
//               label="Date"
//               type="date"
//               value={transportDraft.date}
//               onChangeText={(value) => setTransportDraft((p) => ({ ...p, date: value }))}
//             />
//             <Input
//               label="Time"
//               type="time"
//               value={transportDraft.time}
//               onChangeText={(value) => setTransportDraft((p) => ({ ...p, time: value }))}
//             />
//           </div>
//           <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
//             <Input
//               label="PNR / Ref"
//               value={transportDraft.pnr}
//               onChangeText={(value) => setTransportDraft((p) => ({ ...p, pnr: value }))}
//             />
//             <Input
//               label="Cost"
//               type="number"
//               min={0}
//               step="0.01"
//               value={transportDraft.cost}
//               onChangeText={(value) => setTransportDraft((p) => ({ ...p, cost: value }))}
//             />
//             <Input
//               label="Currency"
//               maxLength={3}
//               value={transportDraft.currency}
//               onChangeText={(value) =>
//                 setTransportDraft((p) => ({ ...p, currency: value.toUpperCase() }))
//               }
//             />
//           </div>
//         </form>
//       </Modal>
//     </div>
//   );
// }
