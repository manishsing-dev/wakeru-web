'use client';

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  useAddAccommodation,
  useAddFlight,
  useAddTransport,
  useDeleteAccommodation,
  useDeleteFlight,
  useDeleteTransport,
  useUpcomingFlights,
  useUpdateAccommodation,
  useUpdateFlight,
  useUpdateTransport,
} from '@/hooks/useTravelPlan';
import { formatCurrency, formatShortDate } from '@/lib/formatters';
import { tripsApi } from '@/api/trips';
import type { RegionCode } from '@/api/client';
import { getActiveQueryScope } from '@/lib/queryScope';
import { sameClaimScope } from '@/lib/settlementClaimNotifications';
import { verifiedPlannerLinkPlan } from '@/lib/plannerLinkReview';
import { buildAtomicBookingLink, verifyAtomicBookingAck, verifyAtomicBookingReadback } from '@/lib/atomicPlannerBookingLink';
import { bookingCostsByStatus, isCancelledBooking } from '@/lib/bookingCostSummary';
import { bookingExpenseDraft } from '@/lib/bookingExpenseDraft';
import type { IStop } from '@/types/trip.types';
import { isBookingLinkConflict, isValidLinkedBookingDate, isValidLinkedTransitTime, type BookingEditTarget } from './bookingScheduleOwnership';
import { showConfirmDialog } from '@/stores/dialog.store';
import { showToast } from '@/stores/toast.store';
import type {
  IAccommodationDetail,
  IFlightDetail,
  ITransportDetail,
  ITravelPlan,
} from '@/types/travelPlan.types';
import { AppIcon, type AppIconName } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Input, FormField } from '@/design-system/components/Input';
import { PLANNER_CURRENCIES, validPlannerCurrency, validatePlannerBooking, plannerCurrencyDecimals } from '@/lib/plannerBookingValidation';
import { Modal } from '@/design-system/components/Modal';
import {
  FlightTicketCard,
  StayTicketCard,
  TransportTicketCard,
  getTransportMeta,
  type QrPassTarget,
} from './BookingTicketCards';

interface TravelPlanLogisticsSectionsProps {
  tripId: string;
  baseCurrency: string;
  stops: IStop[];
  plan: ITravelPlan;
  canEdit: boolean;
  onOpenItineraryDate?: (isoDate: string) => void;
  initialBookingEdit?: BookingEditTarget | null;
  onRefreshPlan?: () => void;
}

type LogisticsTab = 'all' | 'flights' | 'stays' | 'transport';
type TransportMode = 'train' | 'bus' | 'taxi' | 'ferry' | 'cab' | 'car rental' | 'other';

const TRANSPORT_TYPES: Array<{
  value: TransportMode;
  label: string;
  icon: AppIconName;
}> = [
  { value: 'train', label: 'Train', icon: 'train-front' },
  { value: 'bus', label: 'Bus', icon: 'bus' },
  { value: 'cab', label: 'Cab', icon: 'car-taxi-front' },
  { value: 'taxi', label: 'Taxi', icon: 'car-taxi-front' },
  { value: 'ferry', label: 'Ferry', icon: 'ship' },
  { value: 'car rental', label: 'Car rental', icon: 'key-round' },
  { value: 'other', label: 'Other', icon: 'compass' },
];

interface BookingChooserOption {
  id: string;
  label: string;
  subtitle: string;
  icon: AppIconName;
  accent: string;
  kind: 'flight' | 'stay' | 'transport';
  transportType?: TransportMode;
}

const BOOKING_CHOOSER_OPTIONS: BookingChooserOption[] = [
  {
    id: 'flight',
    label: 'Flight',
    subtitle: 'Flight booking, terminal & gate',
    icon: 'plane-takeoff',
    accent: '#0284c7',
    kind: 'flight',
  },
  {
    id: 'stay',
    label: 'Hotel / Stay',
    subtitle: 'Hotel, resort, hostel or villa',
    icon: 'bed-double',
    accent: '#d97706',
    kind: 'stay',
  },
  {
    id: 'train',
    label: 'Train',
    subtitle: 'Rail ticket, PNR & coach route',
    icon: 'train-front',
    accent: '#0f766e',
    kind: 'transport',
    transportType: 'train',
  },
  {
    id: 'bus',
    label: 'Bus',
    subtitle: 'Intercity coach or shuttle',
    icon: 'bus',
    accent: '#4f46e5',
    kind: 'transport',
    transportType: 'bus',
  },
  {
    id: 'cab',
    label: 'Cab / Taxi',
    subtitle: 'Airport transfer or city ride',
    icon: 'car-taxi-front',
    accent: '#d97706',
    kind: 'transport',
    transportType: 'cab',
  },
  {
    id: 'ferry',
    label: 'Ferry',
    subtitle: 'Boat, cruise or sea crossing',
    icon: 'ship',
    accent: '#0284c7',
    kind: 'transport',
    transportType: 'ferry',
  },
  {
    id: 'car rental',
    label: 'Car Rental',
    subtitle: 'Self-drive rental voucher',
    icon: 'key-round',
    accent: '#059669',
    kind: 'transport',
    transportType: 'car rental',
  },
  {
    id: 'other',
    label: 'Other Travel',
    subtitle: 'Metro, cable car or custom',
    icon: 'compass',
    accent: '#475569',
    kind: 'transport',
    transportType: 'other',
  },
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

function PlannerCurrencyField({ id, value, error, onChange }: { id: string; value: string; error?: string; onChange: (value: string) => void }) {
  const invalidOriginal = Boolean(value && !validPlannerCurrency(value));
  return (
    <FormField label="Currency" htmlFor={id} error={error} hint={!error && invalidOriginal ? 'Review the previous currency before saving.' : undefined}>
      <select id={id} value={value} onChange={e => onChange(e.target.value)} aria-invalid={Boolean(error)} className="w-full border px-2 py-2 font-medium" style={TOKEN_SELECT_STYLE}>
        <option value="">Choose currency</option>
        {invalidOriginal ? <option value={value}>{value} · needs review</option> : null}
        {PLANNER_CURRENCIES.map(code => <option key={code} value={code}>{code}</option>)}
      </select>
    </FormField>
  );
}

function flightDraftFromBooking(baseCurrency: string, flight?: IFlightDetail) {
  return {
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
    currency: flight ? String(flight.currency ?? '').trim().toUpperCase() : baseCurrency,
    status: flight?.status ?? 'confirmed',
  };
}

function stayDraftFromBooking(baseCurrency: string, stay?: IAccommodationDetail) {
  return {
    hotelName: stay?.hotelName ?? '',
    address: stay?.address ?? '',
    checkIn: stay?.checkIn ? stay.checkIn.slice(0, 10) : '',
    checkOut: stay?.checkOut ? stay.checkOut.slice(0, 10) : '',
    confirmationNo: stay?.confirmationNo ?? '',
    contact: stay?.contact ?? '',
    cost: String(stay?.cost ?? 0),
    currency: stay ? String(stay.currency ?? '').trim().toUpperCase() : baseCurrency,
    notes: stay?.notes ?? '',
  };
}

function transportDraftFromBooking(baseCurrency: string, item?: ITransportDetail, defaultType: TransportMode = 'train') {
  const normalizedType: TransportMode =
    item?.type === 'car-rental'
      ? 'car rental'
      : TRANSPORT_TYPES.some((t) => t.value === item?.type)
        ? (item?.type as TransportMode)
        : item
          ? 'other'
          : defaultType;
  return {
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
    currency: item ? String(item.currency ?? '').trim().toUpperCase() : baseCurrency,
    notes: item?.notes ?? '',
  };

}

export function TravelPlanLogisticsSections({
  tripId,
  baseCurrency,
  stops,
  plan,
  canEdit,
  onOpenItineraryDate,
  initialBookingEdit,
  onRefreshPlan,
}: TravelPlanLogisticsSectionsProps) {
  const router = useRouter();
  const { data: upcomingFlights = [] } = useUpcomingFlights(tripId);
  // Never surface a stale upcoming response for a booking the saved plan has cancelled.
  // Use the current saved booking details, including a changed travel date or status.
  const activeUpcomingFlights = useMemo(() => {
    const saved = plan.flightDetails ?? [];
    const today = new Date().toISOString().slice(0, 10);
    return upcomingFlights.flatMap(f => {
      const current = f._id && saved.find(item => item._id === f._id);
      return current && !isCancelledBooking(current.status) && (current.date || '').slice(0, 10) >= today ? [current] : [];
    }).sort((a,b) => `${a.date}T${a.time || ''}`.localeCompare(`${b.date}T${b.time || ''}`));
  }, [upcomingFlights, plan.flightDetails]);
  const linkingKeysRef = useRef<Set<string>>(new Set());
  const [linkingKey, setLinkingKey] = useState<string | null>(null);
  const addFlightMutation = useAddFlight(tripId);
  const updateFlightMutation = useUpdateFlight(tripId);
  const deleteFlightMutation = useDeleteFlight(tripId);

  const addAccommodationMutation = useAddAccommodation(tripId);
  const updateAccommodationMutation = useUpdateAccommodation(tripId);
  const deleteAccommodationMutation = useDeleteAccommodation(tripId);

  const addTransportMutation = useAddTransport(tripId);
  const updateTransportMutation = useUpdateTransport(tripId);
  const deleteTransportMutation = useDeleteTransport(tripId);
  const linkReceipts = useRef(new Map<string,string>());
  const linkReadController = useRef<AbortController|null>(null);
  const renderedLinkScope = getActiveQueryScope();
  const latestLinkContext = useRef({scope:renderedLinkScope,tripId,canEdit});
  useLayoutEffect(() => {
    latestLinkContext.current={scope:{userId:renderedLinkScope.userId,region:renderedLinkScope.region},tripId,canEdit};
  }, [tripId,canEdit,renderedLinkScope.userId,renderedLinkScope.region]);
  useEffect(() => () => {
    linkReadController.current?.abort();
    linkReceipts.current.clear();
  }, [tripId,renderedLinkScope.userId,renderedLinkScope.region]);

  const initialFlight = canEdit && initialBookingEdit?.type === 'flight' ? plan.flightDetails?.find(item => item._id === initialBookingEdit.id) : undefined;
  const initialStay = canEdit && initialBookingEdit?.type === 'stay' ? plan.accommodationDetails?.find(item => item._id === initialBookingEdit.id) : undefined;
  const initialTransport = canEdit && initialBookingEdit?.type === 'transport' ? plan.transportDetails?.find(item => item._id === initialBookingEdit.id) : undefined;
  const [activeTab, setActiveTab] = useState<LogisticsTab>('all');
  const [bookingSaveError, setBookingSaveError] = useState('');
  const [validationAttempted, setValidationAttempted] = useState(false);
  const [chooserOpen, setChooserOpen] = useState(false);
  const [qrTarget, setQrTarget] = useState<QrPassTarget | null>(null);

  // An itinerary booking edit target starts the exact existing booking editor on mount.
  const [flightModalOpen, setFlightModalOpen] = useState(Boolean(initialFlight));
  const [editingFlightId, setEditingFlightId] = useState<string | null>(initialFlight?._id ?? null);
  const [flightDraft, setFlightDraft] = useState(() => flightDraftFromBooking(baseCurrency, initialFlight));
  const [stayModalOpen, setStayModalOpen] = useState(Boolean(initialStay));
  const [editingStayId, setEditingStayId] = useState<string | null>(initialStay?._id ?? null);
  const [stayDraft, setStayDraft] = useState(() => stayDraftFromBooking(baseCurrency, initialStay));
  const [transportModalOpen, setTransportModalOpen] = useState(Boolean(initialTransport));
  const [editingTransportId, setEditingTransportId] = useState<string | null>(initialTransport?._id ?? null);
  const [transportDraft, setTransportDraft] = useState(() => transportDraftFromBooking(baseCurrency, initialTransport));

  const flightValidation = validatePlannerBooking('flight', flightDraft);
  const stayValidation = validatePlannerBooking('stay', stayDraft);
  const transportValidation = validatePlannerBooking('transport', transportDraft);
  const fieldError = (kind: 'flight' | 'stay' | 'transport', field: string) =>
    validationAttempted ? ({ flight: flightValidation, stay: stayValidation, transport: transportValidation })[kind].errors[field] : undefined;

  const flights = useMemo(() => plan.flightDetails ?? [], [plan.flightDetails]);
  const stays = useMemo(() => plan.accommodationDetails ?? [], [plan.accommodationDetails]);
  const transports = useMemo(() => plan.transportDetails ?? [], [plan.transportDetails]);
  const totalBookings = flights.length + stays.length + transports.length;

  const logisticsCosts = useMemo(
    () => bookingCostsByStatus([...flights, ...stays, ...transports]),
    [flights, stays, transports],
  );

  const linkedBookingDates = useMemo(() => {
    const map = new Map<string, string>();
    for (const day of plan.itinerary ?? []) {
      const dayIso = (day.date || '').slice(0, 10);
      for (const act of day.activities ?? []) {
        if (act.linkedBookingType && act.linkedBookingId) {
          map.set(`${act.linkedBookingType}:${act.linkedBookingId}`, dayIso);
        }
      }
    }
    return map;
  }, [plan.itinerary]);

  const linkToItinerary = async (opts: {
    date?: string;
    time?: string;
    title: string;
    category: 'stay' | 'transit';
    location?: string;
    bookingType: 'stay' | 'flight' | 'transport';
    bookingId?: string;
    bookingStatus?: string;
  }) => {
    if (!opts.bookingId) {
      showToast.warning('Booking identity unavailable', 'Refresh the saved booking before linking it.');
      onRefreshPlan?.();
      return;
    }
    const key = `${opts.bookingType}:${opts.bookingId}`;
    if (linkingKeysRef.current.size > 0) return;
    const scope=renderedLinkScope;
    const validRegions:RegionCode[]=['IN','US','EU','SEA'];
    if (!sameClaimScope(scope,getActiveQueryScope())||!validRegions.includes(scope.region as RegionCode)||plan.tripId!==tripId) {
      showToast.warning('Review required','Refresh the current trip and booking before linking.');
      return;
    }
    const controller=new AbortController();
    linkReadController.current=controller;
    const current=()=>!controller.signal.aborted&&sameClaimScope(scope,getActiveQueryScope())&&sameClaimScope(scope,latestLinkContext.current.scope)&&latestLinkContext.current.tripId===tripId;
    const readOptions={signal:controller.signal,regionCode:scope.region as RegionCode,skipAuthRefresh:true,skipRetry:true};
    linkingKeysRef.current.add(key);
    setLinkingKey(key);
    const isoDate = (opts.date || '').slice(0, 10);
    try {
      // Never append the array rendered earlier. A fresh authorized full
      // snapshot also proves the booking is still current and not cancelled.
      const before=verifiedPlannerLinkPlan(await tripsApi.getTravelPlan(tripId,undefined,readOptions),tripId);
      if(!current())return;
      if(!before){
        showToast.warning('Link unavailable','The current itinerary could not be verified. No changes were made.');
        onRefreshPlan?.();
        return;
      }
      const review=buildAtomicBookingLink(plan,before,opts.bookingType,opts.bookingId,isoDate);
      if(review.kind==='unavailable'){
        showToast.warning('Link unavailable',review.reason);
        onRefreshPlan?.();
        return;
      }
      if(review.kind==='existing'){
        onRefreshPlan?.();
        onOpenItineraryDate?.(review.date);
        showToast.info('Already in itinerary',`${opts.title} is already shown on ${formatShortDate(review.date)}.`);
        return;
      }
      if(!latestLinkContext.current.canEdit||!canEdit){
        showToast.warning('Link unavailable','You do not have current permission to edit this itinerary.');
        return;
      }
      const body=review.body;
      // Submit the exact server-owned atomic append. Never transmit existing
      // itinerary activities or invent an accommodation check-in time.
      const fingerprint=JSON.stringify([scope.userId,scope.region,tripId,key,body]);
      if(!linkReceipts.current.has(fingerprint))linkReceipts.current.set(fingerprint,crypto.randomUUID());
      const options={regionCode:scope.region as RegionCode,skipAuthRefresh:true,skipRetry:true,idempotencyKey:linkReceipts.current.get(fingerprint)!,headers:{'X-Wakeru-Reviewed-Planner-Write':'true'}};
      if(!current()||!latestLinkContext.current.canEdit)return;
      const response=await tripsApi.linkManualBooking(tripId,body,options);
      if(!current())return;
      const ack=verifyAtomicBookingAck(response,tripId,review);
      const after=verifiedPlannerLinkPlan(await tripsApi.getTravelPlan(tripId,undefined,readOptions),tripId);
      if(!current())return;
      onRefreshPlan?.();
      if(!ack||!after||!verifyAtomicBookingReadback(after,review,ack)){
        showToast.warning('Link not confirmed','Review the refreshed itinerary before trying again.');
        return;
      }
      linkReceipts.current.delete(fingerprint);
      showToast.success('Shown in itinerary',`${opts.title} linked to ${formatShortDate(isoDate)} without adding an expense.`);
      onOpenItineraryDate?.(isoDate);
    } catch (err) {
      if(!current())return;
      onRefreshPlan?.();
      showToast.fromError(err, 'Link not confirmed — refresh itinerary before retrying');
    } finally {
      if(linkReadController.current===controller){
        linkReadController.current=null;
        linkingKeysRef.current.delete(key);
        setLinkingKey(prev=>prev===key?null:prev);
      }
    }
  };

  const openLinkedExpense = (opts: {
    title: string;
    amount?: number;
    currency?: string;
    category: 'stay' | 'transport';
    stopId?: string;
  }) => {
    const params = new URLSearchParams();
    if (opts.title) params.set('title', opts.title);
    const draft=bookingExpenseDraft({cost:opts.amount,currency:opts.currency,stopId:opts.stopId},stops);
    if (draft.amount!==undefined) params.set('amount',String(draft.amount));
    if (draft.stopId) params.set('stopId',draft.stopId);
    params.set('bookingCurrency',draft.bookingCurrency || 'unknown');
    params.set('category', opts.category);
    if (draft.needsAmount) showToast.info('Confirm booking amount', 'Choose a stop with the original booking currency and enter the expense amount. No currency conversion was assumed.');
    router.push(`/trips/${tripId}/expenses/add?${params.toString()}`);
  };

  const openFlightModal = (flight?: IFlightDetail) => {
    setBookingSaveError('');
    setValidationAttempted(false);
    setEditingFlightId(flight?._id ?? null);
    setFlightDraft(flightDraftFromBooking(baseCurrency, flight));
    setFlightModalOpen(true);
  };

  const openStayModal = (stay?: IAccommodationDetail) => {
    setBookingSaveError('');
    setValidationAttempted(false);
    setEditingStayId(stay?._id ?? null);
    setStayDraft(stayDraftFromBooking(baseCurrency, stay));
    setStayModalOpen(true);
  };

  const openTransportModal = (item?: ITransportDetail, defaultType: TransportMode = 'train') => {
    setBookingSaveError('');
    setValidationAttempted(false);
    setEditingTransportId(item?._id ?? null);
    setTransportDraft(transportDraftFromBooking(baseCurrency, item, defaultType));
    setTransportModalOpen(true);
  };

  const handleChooseBookingType = (opt: BookingChooserOption) => {
    setChooserOpen(false);
    if (opt.kind === 'flight') {
      openFlightModal();
      return;
    }
    if (opt.kind === 'stay') {
      openStayModal();
      return;
    }
    openTransportModal(undefined, opt.transportType ?? 'train');
  };

  const handleSaveFlight = async (e: React.FormEvent) => {
    e.preventDefault();
    setBookingSaveError('');
    setValidationAttempted(true);
    const { errors, cost, currency } = flightValidation;
    if (Object.keys(errors).length) {
      setBookingSaveError('Please correct the highlighted fields before saving.');
      return;
    }
    if (editingFlightId && linkedBookingDates.has(`flight:${editingFlightId}`) &&
        (!isValidLinkedBookingDate(flightDraft.date) || !isValidLinkedTransitTime(flightDraft.time))) {
      setBookingSaveError('A linked transit booking requires its actual travel date and time (24-hour format).');
      return;
    }
    const payload = {
      type: flightDraft.type,
      airline: flightDraft.airline.trim(),
      flightNo: flightDraft.flightNo.trim(),
      from: flightDraft.from.trim(),
      to: flightDraft.to.trim(),
      ...(editingFlightId || flightDraft.date ? { date: flightDraft.date } : {}),
      time: flightDraft.time.trim(),
      ...(editingFlightId || flightDraft.duration.trim() ? { duration: flightDraft.duration.trim() } : {}),
      ...(editingFlightId || flightDraft.terminal.trim() ? { terminal: flightDraft.terminal.trim() } : {}),
      ...(editingFlightId || flightDraft.gate.trim() ? { gate: flightDraft.gate.trim() } : {}),
      ...(editingFlightId || flightDraft.bookingRef.trim() ? { bookingRef: flightDraft.bookingRef.trim() } : {}),
      ...(editingFlightId && flights.some(flight => flight._id === editingFlightId && flight.confirmationNo !== undefined) ? { confirmationNo: flightDraft.bookingRef.trim() } : {}),
      cost,
      ...(currency || editingFlightId ? {currency:currency || ''} : {}),
      status: flightDraft.status,
    };

    try {
      if (editingFlightId) {
        await updateFlightMutation.mutateAsync({ flightId: editingFlightId, data: payload });
        showToast.success('Flight updated', 'Flight details saved.');
      } else {
        await addFlightMutation.mutateAsync(payload);
        showToast.success('Flight added', 'Flight added to your trip plan.');
      }
      setFlightModalOpen(false);
    } catch (err) {
      if (isBookingLinkConflict(err)) setBookingSaveError(err instanceof Error ? err.message : 'The linked itinerary schedule could not be updated.');
      showToast.fromError(err, 'Could not save flight');
    }
  };

  const handleDeleteFlight = (flightId: string, label: string) => {
    if (linkedBookingDates.has(`flight:${flightId}`)) {
      showToast.info('Linked booking', 'This booking has an itinerary link and cannot be deleted independently.');
      return;
    }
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
    setBookingSaveError('');
    setValidationAttempted(true);
    const { errors, cost, currency } = stayValidation;
    if (Object.keys(errors).length) {
      setBookingSaveError('Please correct the highlighted fields before saving.');
      return;
    }
    if (editingStayId && linkedBookingDates.has(`stay:${editingStayId}`) && !isValidLinkedBookingDate(stayDraft.checkIn)) {
      setBookingSaveError('A linked stay requires a valid check-in date.');
      return;
    }

    const payload = {
      hotelName: stayDraft.hotelName.trim(),
      address: stayDraft.address.trim(),
      ...(editingStayId || stayDraft.checkIn ? { checkIn: stayDraft.checkIn } : {}),
      ...(editingStayId || stayDraft.checkOut ? { checkOut: stayDraft.checkOut } : {}),
      confirmationNo: stayDraft.confirmationNo.trim(),
      contact: stayDraft.contact.trim(),
      cost,
      ...(currency || editingStayId ? {currency:currency || ''} : {}),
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
      if (isBookingLinkConflict(err)) setBookingSaveError(err instanceof Error ? err.message : 'The linked itinerary schedule could not be updated.');
      showToast.fromError(err, 'Could not save stay');
    }
  };

  const handleDeleteStay = (accommodationId: string, label: string) => {
    if (linkedBookingDates.has(`stay:${accommodationId}`)) {
      showToast.info('Linked booking', 'This booking has an itinerary link and cannot be deleted independently.');
      return;
    }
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
    setBookingSaveError('');
    setValidationAttempted(true);
    const { errors, cost, currency } = transportValidation;
    if (Object.keys(errors).length) {
      setBookingSaveError('Please correct the highlighted fields before saving.');
      return;
    }
    if (editingTransportId && linkedBookingDates.has(`transport:${editingTransportId}`) &&
        (!isValidLinkedBookingDate(transportDraft.date) || !isValidLinkedTransitTime(transportDraft.time))) {
      setBookingSaveError('A linked transit booking requires its actual travel date and time (24-hour format).');
      return;
    }
    const payload = {
      type: transportDraft.type,
      operator: transportDraft.operator.trim(),
      pnr: transportDraft.pnr.trim(),
      from: transportDraft.from.trim(),
      to: transportDraft.to.trim(),
      ...(editingTransportId || transportDraft.date ? { date: transportDraft.date } : {}),
      time: transportDraft.time.trim(),
      ...(editingTransportId || transportDraft.duration.trim() ? { duration: transportDraft.duration.trim() } : {}),
      ...(editingTransportId || transportDraft.bookingRef.trim() ? { bookingRef: transportDraft.bookingRef.trim() } : {}),
      cost,
      ...(currency || editingTransportId ? {currency:currency || ''} : {}),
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
      if (isBookingLinkConflict(err)) setBookingSaveError(err instanceof Error ? err.message : 'The linked itinerary schedule could not be updated.');
      showToast.fromError(err, 'Could not save transport');
    }
  };

  const handleDeleteTransport = (transportId: string, label: string) => {
    if (linkedBookingDates.has(`transport:${transportId}`)) {
      showToast.info('Linked booking', 'This booking has an itinerary link and cannot be deleted independently.');
      return;
    }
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

  // Only show filter tabs for categories that actually have saved bookings
  const availableTabs = useMemo(() => {
    const list: Array<{ key: LogisticsTab; label: string; count: number; icon: AppIconName }> = [
      { key: 'all', label: 'All', count: totalBookings, icon: 'layers' },
    ];
    if (flights.length > 0) {
      list.push({ key: 'flights', label: 'Flights', count: flights.length, icon: 'plane' });
    }
    if (stays.length > 0) {
      list.push({ key: 'stays', label: 'Stays', count: stays.length, icon: 'hotel' });
    }
    if (transports.length > 0) {
      list.push({ key: 'transport', label: 'Travel', count: transports.length, icon: 'train-front' });
    }
    return list;
  }, [flights.length, stays.length, totalBookings, transports.length]);

  const effectiveTab: LogisticsTab = availableTabs.some((t) => t.key === activeTab)
    ? activeTab
    : 'all';

  // Only render a section when it has items (never show empty Train/Flight/Stay boxes)
  const showFlights = flights.length > 0 && (effectiveTab === 'all' || effectiveTab === 'flights');
  const showStays = stays.length > 0 && (effectiveTab === 'all' || effectiveTab === 'stays');
  const showTransport =
    transports.length > 0 && (effectiveTab === 'all' || effectiveTab === 'transport');

  const selectedTransportMeta = getTransportMeta(transportDraft.type);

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
            <AppIcon name="ticket" size={17} />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                className="truncate text-base font-bold"
                style={{ color: 'var(--token-semantic-colors-text-primary)' }}
              >
                Bookings &amp; Tickets
              </h2>
              {logisticsCosts.active.map(({ currency, amount }) => (
                <Badge key={currency} variant="neutral" size="sm">
                  Active: {currency} {formatCurrency(amount, currency, undefined, plannerCurrencyDecimals(currency))}
                </Badge>
              ))}
              {logisticsCosts.activeUnknownCount > 0 && <Badge variant="warning" size="sm">Active cost currency unavailable ({logisticsCosts.activeUnknownCount})</Badge>}
              {logisticsCosts.cancelled.map(({ currency, amount }) => (
                <Badge key={`cancelled-${currency}`} variant="warning" size="sm">
                  Cancelled record: {currency} {formatCurrency(amount, currency, undefined, plannerCurrencyDecimals(currency))}
                </Badge>
              ))}
              {logisticsCosts.cancelledUnknownCount > 0 && <Badge variant="warning" size="sm">Cancelled cost currency unavailable ({logisticsCosts.cancelledUnknownCount})</Badge>}
            </div>
            <p
              className="truncate text-xs"
              style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
            >
              {totalBookings === 0
                ? 'Keep boarding passes, stays & travel tickets in one place'
                : `${logisticsCosts.activeCount} active · ${logisticsCosts.cancelledCount} cancelled · recorded prices by currency`}
            </p>
            {logisticsCosts.cancelledCount > 0 ? (
              <p className="text-xs" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                Cancellation does not confirm a refund or change actual spend.
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {availableTabs.length > 2 ? (
            <div
              role="tablist"
              aria-label="Filter bookings"
              className="flex items-center gap-1 overflow-x-auto border p-1 scrollbar-none"
              style={{
                borderRadius: 'var(--token-semantic-radii-pill)',
                borderColor: 'var(--token-semantic-colors-border-subtle)',
                backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
              }}
            >
              {availableTabs.map((tab) => {
                const selected = effectiveTab === tab.key;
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
          ) : null}

          {canEdit ? (
            <Button
              variant="primary"
              size="sm"
              onClick={() => setChooserOpen(true)}
              leftIcon={<AppIcon name="plus" size={14} />}
            >
              Add booking
            </Button>
          ) : null}
        </div>
      </div>

      <div className="space-y-5 p-3 sm:p-4">
        {initialBookingEdit && !initialFlight && !initialStay && !initialTransport ? (
          <p role="status" className="rounded-lg border p-3 text-sm">The linked booking could not be found in this plan. Review the available bookings; no booking was changed.</p>
        ) : null}
        {/* Upcoming Flight Callout */}
        {activeUpcomingFlights.length > 0 ? (
          <div
            className="flex flex-wrap items-center justify-between gap-2.5 border border-l-4 px-3.5 py-2.5 text-xs"
            style={{
              borderRadius: 'var(--token-semantic-radii-control)',
              borderColor: 'var(--token-semantic-colors-border-subtle)',
              borderLeftColor: '#0284c7',
              backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
            }}
          >
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <AppIcon name="plane-takeoff" size={15} color="#0284c7" className="shrink-0" />
              <span
                className="font-bold"
                style={{ color: 'var(--token-semantic-colors-text-primary)' }}
              >
                Next flight: {activeUpcomingFlights[0].from || 'Origin'} →{' '}
                {activeUpcomingFlights[0].to || 'Destination'}
              </span>
              <span style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                {activeUpcomingFlights[0].date ? formatShortDate(activeUpcomingFlights[0].date) : ''}
                {activeUpcomingFlights[0].time ? ` at ${activeUpcomingFlights[0].time}` : ''}
              </span>
            </div>
            <Badge variant="info" size="sm">
              {activeUpcomingFlights.length} upcoming
            </Badge>
          </div>
        ) : null}

        {/* Unified Empty State when NO bookings exist (never show empty Train/Flight/Stay boxes) */}
        {totalBookings === 0 ? (
          <div
            className="flex flex-col items-center justify-center gap-4 border border-dashed px-5 py-8 text-center"
            style={{
              borderRadius: 'var(--token-semantic-radii-card)',
              borderColor: 'var(--token-semantic-colors-border-default)',
              backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
            }}
          >
            <span
              className="grid h-12 w-12 place-items-center rounded-2xl border"
              style={{
                borderColor: 'var(--token-semantic-colors-border-subtle)',
                backgroundColor: 'var(--token-semantic-colors-surface-raised)',
                color: 'var(--token-semantic-colors-interaction-primary-default)',
              }}
            >
              <AppIcon name="ticket" size={22} />
            </span>

            <div className="max-w-md space-y-1">
              <p
                className="text-sm font-bold"
                style={{ color: 'var(--token-semantic-colors-text-primary)' }}
              >
                No bookings or tickets yet
              </p>
              <p
                className="text-xs leading-relaxed"
                style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
              >
                Add only what you need for this trip — flights, hotel stays, trains, buses, cabs,
                or ferries.
              </p>
            </div>

            {canEdit ? (
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => setChooserOpen(true)}
                  leftIcon={<AppIcon name="plus" size={14} />}
                >
                  Add booking
                </Button>
                {BOOKING_CHOOSER_OPTIONS.slice(0, 5).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleChooseBookingType(opt)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors hover:bg-surface-muted"
                    style={{
                      borderColor: 'var(--token-semantic-colors-border-default)',
                      backgroundColor: 'var(--token-semantic-colors-surface-raised)',
                      color: 'var(--token-semantic-colors-text-primary)',
                    }}
                  >
                    <AppIcon name={opt.icon} size={13} color={opt.accent} />
                    <span>{opt.label}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Flights Section (only rendered when flights exist) */}
        {showFlights ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="grid h-7 w-7 place-items-center rounded-lg bg-sky-500/12 text-sky-600">
                  <AppIcon name="plane-takeoff" size={14} />
                </span>
                <h3
                  className="text-sm font-bold"
                  style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                >
                  Flights
                </h3>
                <Badge variant="info" size="sm">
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

            <div className="grid grid-cols-1 gap-3 min-[960px]:grid-cols-2 min-[1600px]:grid-cols-3">
              {flights.map((flight, index) => (
                <FlightTicketCard
                  key={flight._id || `${flight.flightNo}-${index}`}
                  flight={flight}
                  baseCurrency={baseCurrency}
                  canEdit={canEdit}
                  isDeleting={deleteFlightMutation.isPending}
                  isLinked={Boolean(flight._id && linkedBookingDates.has(`flight:${flight._id}`))}
                  isLinking={Boolean(linkingKey)}
                  onShowQr={setQrTarget}
                  onLinkItinerary={() =>
                    void linkToItinerary({
                      date: flight.date,
                      time: flight.time,
                      title: `Flight ${flight.from || ''} → ${flight.to || ''}`.trim(),
                      category: 'transit',
                      location: flight.to,
                      bookingType: 'flight',
                      bookingId: flight._id,
                      bookingStatus: flight.status,
                    })
                  }
                  onLinkExpense={() =>
                    openLinkedExpense({
                      title: `Flight: ${flight.from || ''} → ${flight.to || ''}`.trim(),
                      amount: flight.cost,
                      currency: flight.currency,
                      category: 'transport',
                    })
                  }
                  onEdit={() => openFlightModal(flight)}
                  onDelete={() =>
                    handleDeleteFlight(
                      flight._id!,
                      `${flight.from || ''} to ${flight.to || ''}`.trim() || 'flight',
                    )
                  }
                />
              ))}
            </div>
          </div>
        ) : null}

        {/* Stays Section (only rendered when stays exist) */}
        {showStays ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="grid h-7 w-7 place-items-center rounded-lg bg-amber-500/12 text-amber-600">
                  <AppIcon name="bed-double" size={14} />
                </span>
                <h3
                  className="text-sm font-bold"
                  style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                >
                  Hotels &amp; Stays
                </h3>
                <Badge variant="warning" size="sm">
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

            <div className="grid grid-cols-1 gap-3 min-[960px]:grid-cols-2 min-[1600px]:grid-cols-3">
              {stays.map((stay, index) => (
                <StayTicketCard
                  key={stay._id || `${stay.hotelName}-${index}`}
                  stay={stay}
                  baseCurrency={baseCurrency}
                  canEdit={canEdit}
                  isDeleting={deleteAccommodationMutation.isPending}
                  isLinked={Boolean(stay._id && linkedBookingDates.has(`stay:${stay._id}`))}
                  isLinking={Boolean(linkingKey)}
                  onShowQr={setQrTarget}
                  onLinkItinerary={() =>
                    void linkToItinerary({
                      date: stay.checkIn,
                      title: `Hotel check-in · ${stay.hotelName || 'Stay'}`,
                      category: 'stay',
                      location: stay.address || stay.hotelName,
                      bookingType: 'stay',
                      bookingId: stay._id,
                      bookingStatus: stay.status,
                    })
                  }
                  onLinkExpense={() =>
                    openLinkedExpense({
                      title: stay.hotelName || 'Hotel stay',
                      amount: stay.cost,
                      currency: stay.currency,
                      category: 'stay',
                      stopId: stay.stopId,
                    })
                  }
                  onEdit={() => openStayModal(stay)}
                  onDelete={() => handleDeleteStay(stay._id!, stay.hotelName || 'stay')}
                />
              ))}
            </div>
          </div>
        ) : null}

        {/* Trains, Buses, Cabs & Other Travel Section (only rendered when transports exist) */}
        {showTransport ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="grid h-7 w-7 place-items-center rounded-lg bg-teal-500/12 text-teal-700">
                  <AppIcon name="train-front" size={14} />
                </span>
                <h3
                  className="text-sm font-bold"
                  style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                >
                  Trains &amp; Travel Passes
                </h3>
                <Badge variant="success" size="sm">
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
                  Add travel
                </Button>
              ) : null}
            </div>

            <div className="grid grid-cols-1 gap-3 min-[960px]:grid-cols-2 min-[1600px]:grid-cols-3">
              {transports.map((item, index) => (
                <TransportTicketCard
                  key={item._id || `${item.type}-${index}`}
                  item={item}
                  baseCurrency={baseCurrency}
                  canEdit={canEdit}
                  isDeleting={deleteTransportMutation.isPending}
                  isLinked={Boolean(item._id && linkedBookingDates.has(`transport:${item._id}`))}
                  isLinking={Boolean(linkingKey)}
                  onShowQr={setQrTarget}
                  onLinkItinerary={() =>
                    void linkToItinerary({
                      date: item.date,
                      time: item.time,
                      title: `${item.type}: ${item.from || ''} → ${item.to || ''}`.trim(),
                      category: 'transit',
                      location: item.to,
                      bookingType: 'transport',
                      bookingId: item._id,
                      bookingStatus: item.status,
                    })
                  }
                  onLinkExpense={() =>
                    openLinkedExpense({
                      title: `${item.type}: ${item.from || ''} → ${item.to || ''}`.trim(),
                      amount: item.cost,
                      currency: item.currency,
                      category: 'transport',
                    })
                  }
                  onEdit={() => openTransportModal(item)}
                  onDelete={() =>
                    handleDeleteTransport(
                      item._id!,
                      `${item.from || ''} to ${item.to || ''}`.trim() || 'transport',
                    )
                  }
                />
              ))}
            </div>
          </div>
        ) : null}
      </div>

      {/* Booking Type Chooser Modal */}
      <Modal
        isOpen={chooserOpen}
        onClose={() => setChooserOpen(false)}
        title="Add a booking or ticket"
        description="Choose what type of entry you are adding to this trip."
        size="md"
      >
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-2">
          {BOOKING_CHOOSER_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleChooseBookingType(opt)}
              className="flex cursor-pointer items-center gap-3 rounded-2xl border p-3 text-left transition-all hover:scale-[1.01] hover:bg-surface-muted active:scale-[0.99]"
              style={{
                borderColor: 'var(--token-semantic-colors-border-subtle)',
                backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
              }}
            >
              <span
                className="grid h-10 w-10 shrink-0 place-items-center rounded-xl"
                style={{
                  backgroundColor: `color-mix(in oklab, ${opt.accent} 16%, transparent)`,
                  color: opt.accent,
                }}
              >
                <AppIcon name={opt.icon} size={18} color={opt.accent} />
              </span>
              <div className="min-w-0">
                <p
                  className="truncate text-sm font-bold"
                  style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                >
                  {opt.label}
                </p>
                <p
                  className="line-clamp-1 text-[11px]"
                  style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                >
                  {opt.subtitle}
                </p>
              </div>
            </button>
          ))}
        </div>
      </Modal>

      {/* Digital QR Pass Modal */}
      <Modal
        isOpen={Boolean(qrTarget)}
        onClose={() => setQrTarget(null)}
        title="Manual booking reference"
        description={qrTarget?.subtitle}
        size="sm"
        variant="center"
      >
        {qrTarget ? (
          <div className="flex flex-col items-center gap-4 py-2 text-center">
            <p className="font-semibold">{qrTarget.title}</p>
            <p role="note" className="text-sm" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
              Reference only — not valid for boarding or check-in. Use the original carrier or accommodation provider document.
            </p>
            <div className="flex w-full flex-col items-center gap-1 text-slate-900 dark:text-slate-100">
              <span
                className="mt-1 rounded-full px-3 py-1 font-mono text-xs font-bold"
                style={{
                  backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                  color: 'var(--token-semantic-colors-text-primary)',
                }}
              >
                {qrTarget.code ? `REF: ${qrTarget.code}` : 'No booking reference entered'}
              </span>
            </div>
          </div>
        ) : null}
      </Modal>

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
        <form noValidate id="plan-flight-form" onSubmit={(e) => void handleSaveFlight(e)} className="space-y-3">
          <p className="text-xs leading-relaxed" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>Enter the flight route and any ticket details you have. Date and time can be added later unless linked to an itinerary.</p>
          {bookingSaveError ? <div role="alert" className="rounded-lg border p-3 text-sm" style={{ borderColor: 'var(--token-semantic-colors-feedback-danger)' }}><strong>Booking change not saved.</strong> {bookingSaveError} Your draft remains here. {onRefreshPlan && !bookingSaveError.startsWith('Please correct') ? <Button type="button" size="sm" variant="outline" onClick={onRefreshPlan}>Refresh itinerary</Button> : null}</div> : null}
          {editingFlightId && linkedBookingDates.has(`flight:${editingFlightId}`) ? <p role="note" className="text-xs">This booking is linked to the itinerary. Save changes here; the server must confirm any linked schedule change.</p> : null}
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
              placeholder="e.g. Singapore Airlines"
              error={fieldError('flight', 'airline')}
              value={flightDraft.airline}
              onChangeText={(value) => setFlightDraft((p) => ({ ...p, airline: value }))}
            />
            <Input
              label="Flight number"
              placeholder="e.g. SQ 923"
              error={fieldError('flight', 'flightNo')}
              value={flightDraft.flightNo}
              onChangeText={(value) => setFlightDraft((p) => ({ ...p, flightNo: value }))}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="From"
              placeholder="e.g. Surabaya (SUB)"
              error={fieldError('flight', 'from')}
              value={flightDraft.from}
              onChangeText={(value) => setFlightDraft((p) => ({ ...p, from: value }))}
              required
            />
            <Input
              label="To"
              placeholder="e.g. Singapore (SIN)"
              error={fieldError('flight', 'to')}
              value={flightDraft.to}
              onChangeText={(value) => setFlightDraft((p) => ({ ...p, to: value }))}
              required
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Input
              label="Date"
              type="date"
              error={fieldError('flight', 'date')}
              value={flightDraft.date}
              onChangeText={(value) => setFlightDraft((p) => ({ ...p, date: value }))}
            />
            <Input
              label="Time"
              type="time"
              error={fieldError('flight', 'time')}
              value={flightDraft.time}
              onChangeText={(value) => setFlightDraft((p) => ({ ...p, time: value }))}
            />
            <Input
              label="Duration"
              placeholder="e.g. 3h 25m"
              error={fieldError('flight', 'duration')}
              value={flightDraft.duration}
              onChangeText={(value) => setFlightDraft((p) => ({ ...p, duration: value }))}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Terminal"
              placeholder="e.g. 2E"
              error={fieldError('flight', 'terminal')}
              value={flightDraft.terminal}
              onChangeText={(value) => setFlightDraft((p) => ({ ...p, terminal: value }))}
            />
            <Input
              label="Gate"
              placeholder="e.g. C21"
              error={fieldError('flight', 'gate')}
              value={flightDraft.gate}
              onChangeText={(value) => setFlightDraft((p) => ({ ...p, gate: value }))}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Input
              label="Booking ref"
              error={fieldError('flight', 'bookingRef')}
              value={flightDraft.bookingRef}
              onChangeText={(value) => setFlightDraft((p) => ({ ...p, bookingRef: value }))}
            />
            <Input
              label="Cost"
              type="text"
              inputMode="decimal"
              placeholder="0.00"
              error={fieldError('flight', 'cost')}
              value={flightDraft.cost}
              onChangeText={(value) => setFlightDraft((p) => ({ ...p, cost: value }))}
            />
            <PlannerCurrencyField
              id="plan-flight-currency"
              value={flightDraft.currency}
              error={fieldError('flight', 'currency')}
              onChange={(value) => setFlightDraft((p) => ({ ...p, currency: value }))}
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
                addAccommodationMutation.isPending || updateAccommodationMutation.isPending
              }
            >
              Save stay
            </Button>
          </div>
        }
      >
        <form noValidate id="plan-stay-form" onSubmit={(e) => void handleSaveStay(e)} className="space-y-3">
          <p className="text-xs leading-relaxed" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>Record a named property, stay dates and its original cost. A reservation reference is optional.</p>
          {bookingSaveError ? <div role="alert" className="rounded-lg border p-3 text-sm" style={{ borderColor: 'var(--token-semantic-colors-feedback-danger)' }}><strong>Booking change not saved.</strong> {bookingSaveError} Your draft remains here. {onRefreshPlan && !bookingSaveError.startsWith('Please correct') ? <Button type="button" size="sm" variant="outline" onClick={onRefreshPlan}>Refresh itinerary</Button> : null}</div> : null}
          {editingStayId && linkedBookingDates.has(`stay:${editingStayId}`) ? <p role="note" className="text-xs">This booking is linked to the itinerary. Save changes here; the server must confirm any linked schedule change.</p> : null}
          <Input
            label="Property name"
            placeholder="e.g. Zostel Manali"
              error={fieldError('stay', 'hotelName')}
            value={stayDraft.hotelName}
            onChangeText={(value) => setStayDraft((p) => ({ ...p, hotelName: value }))}
            required
          />
          <Input
            label="Address"
            placeholder="Street or neighborhood"
              error={fieldError('stay', 'address')}
            value={stayDraft.address}
            onChangeText={(value) => setStayDraft((p) => ({ ...p, address: value }))}
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Check-in"
              type="date"
              error={fieldError('stay', 'checkIn')}
              value={stayDraft.checkIn}
              onChangeText={(value) => setStayDraft((p) => ({ ...p, checkIn: value }))}
            />
            <Input
              label="Check-out"
              type="date"
              min={stayDraft.checkIn || undefined}
              error={fieldError('stay', 'checkOut')}
              value={stayDraft.checkOut}
              onChangeText={(value) => setStayDraft((p) => ({ ...p, checkOut: value }))}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Input
              label="Confirmation #"
              error={fieldError('stay', 'confirmationNo')}
              value={stayDraft.confirmationNo}
              onChangeText={(value) => setStayDraft((p) => ({ ...p, confirmationNo: value }))}
            />
            <Input
              label="Cost"
              type="text"
              inputMode="decimal"
              placeholder="0.00"
              error={fieldError('stay', 'cost')}
              value={stayDraft.cost}
              onChangeText={(value) => setStayDraft((p) => ({ ...p, cost: value }))}
            />
            <PlannerCurrencyField
              id="plan-stay-currency"
              value={stayDraft.currency}
              error={fieldError('stay', 'currency')}
              onChange={(value) => setStayDraft((p) => ({ ...p, currency: value }))}
            />
          </div>
          <Input label="Contact" placeholder="Phone, email or host name" value={stayDraft.contact} error={fieldError('stay', 'contact')} onChangeText={(value) => setStayDraft(p => ({ ...p, contact: value }))} />
          <Input
            label="Notes"
              error={fieldError('stay', 'notes')}
            value={stayDraft.notes}
            onChangeText={(value) => setStayDraft((p) => ({ ...p, notes: value }))}
          />
        </form>
      </Modal>

      {/* Transport Modal */}
      <Modal
        isOpen={transportModalOpen}
        onClose={() => setTransportModalOpen(false)}
        title={
          editingTransportId
            ? `Edit ${selectedTransportMeta.label.toLowerCase()}`
            : `Add ${selectedTransportMeta.label.toLowerCase()}`
        }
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
              isLoading={addTransportMutation.isPending || updateTransportMutation.isPending}
            >
              Save {selectedTransportMeta.label.toLowerCase()}
            </Button>
          </div>
        }
      >
        <form noValidate id="plan-transport-form" onSubmit={(e) => void handleSaveTransport(e)} className="space-y-3">
          <p className="text-xs leading-relaxed" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>Record pickup and drop-off details. Add schedule and ticket details when available.</p>
          {bookingSaveError ? <div role="alert" className="rounded-lg border p-3 text-sm" style={{ borderColor: 'var(--token-semantic-colors-feedback-danger)' }}><strong>Booking change not saved.</strong> {bookingSaveError} Your draft remains here. {onRefreshPlan && !bookingSaveError.startsWith('Please correct') ? <Button type="button" size="sm" variant="outline" onClick={onRefreshPlan}>Refresh itinerary</Button> : null}</div> : null}
          {editingTransportId && linkedBookingDates.has(`transport:${editingTransportId}`) ? <p role="note" className="text-xs">This booking is linked to the itinerary. Save changes here; the server must confirm any linked schedule change.</p> : null}
          <div>
            <p
              className="mb-1.5 text-xs font-semibold"
              style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
            >
              Travel mode
            </p>
            <div className="flex flex-wrap gap-1.5">
              {TRANSPORT_TYPES.map((t) => {
                const active = transportDraft.type === t.value;
                const meta = getTransportMeta(t.value);
                return (
                  <button
                    key={t.value}
                    type="button"
                    onClick={() => setTransportDraft((p) => ({ ...p, type: t.value }))}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors"
                    style={{
                      borderColor: active
                        ? meta.accent
                        : 'var(--token-semantic-colors-border-default)',
                      backgroundColor: active
                        ? meta.accent
                        : 'var(--token-semantic-colors-surface-sunken)',
                      color: active ? '#ffffff' : 'var(--token-semantic-colors-text-primary)',
                    }}
                  >
                    <AppIcon
                      name={t.icon}
                      size={13}
                      color={active ? '#ffffff' : meta.accent}
                    />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <Input
            label="Operator / Line"
            placeholder="e.g. Special Express / Eurostar / RedBus"
              error={fieldError('transport', 'operator')}
            value={transportDraft.operator}
            onChangeText={(value) => setTransportDraft((p) => ({ ...p, operator: value }))}
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="From"
              placeholder="Origin station or pickup"
              error={fieldError('transport', 'from')}
              value={transportDraft.from}
              onChangeText={(value) => setTransportDraft((p) => ({ ...p, from: value }))}
              required
            />
            <Input
              label="To"
              placeholder="Destination station or dropoff"
              error={fieldError('transport', 'to')}
              value={transportDraft.to}
              onChangeText={(value) => setTransportDraft((p) => ({ ...p, to: value }))}
              required
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Date"
              type="date"
              error={fieldError('transport', 'date')}
              value={transportDraft.date}
              onChangeText={(value) => setTransportDraft((p) => ({ ...p, date: value }))}
            />
            <Input
              label="Time"
              type="time"
              error={fieldError('transport', 'time')}
              value={transportDraft.time}
              onChangeText={(value) => setTransportDraft((p) => ({ ...p, time: value }))}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Input
              label="PNR / Ticket #"
              error={fieldError('transport', 'pnr')}
              value={transportDraft.pnr}
              onChangeText={(value) => setTransportDraft((p) => ({ ...p, pnr: value }))}
            />
            <Input
              label="Cost"
              type="text"
              inputMode="decimal"
              placeholder="0.00"
              error={fieldError('transport', 'cost')}
              value={transportDraft.cost}
              onChangeText={(value) => setTransportDraft((p) => ({ ...p, cost: value }))}
            />
            <PlannerCurrencyField
              id="plan-transport-currency"
              value={transportDraft.currency}
              error={fieldError('transport', 'currency')}
              onChange={(value) => setTransportDraft((p) => ({ ...p, currency: value }))}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input label="Duration" placeholder="e.g. 2h 15m" value={transportDraft.duration} error={fieldError('transport', 'duration')} onChangeText={(value) => setTransportDraft(p => ({ ...p, duration: value }))} />
            <Input label="Booking reference" value={transportDraft.bookingRef} error={fieldError('transport', 'bookingRef')} onChangeText={(value) => setTransportDraft(p => ({ ...p, bookingRef: value }))} />
          </div>
          <Input
            label="Seat / Coach / Notes"
            placeholder="e.g. Coach B2 · Seat 12B"
              error={fieldError('transport', 'notes')}
            value={transportDraft.notes}
            onChangeText={(value) => setTransportDraft((p) => ({ ...p, notes: value }))}
          />
        </form>
      </Modal>
    </section>
  );
}
