'use client';

import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  useVendorFinanceSession,
  useUpdateBookingRequestStatus,
  useVendorBookingDetail,
  useVendorBookingRequestsPaged,
} from '@/hooks/useLocal';
import { useDebouncedValue } from '@/hooks/useDebounce';
import { BusinessDetailDrawer } from '@/features/vendor/BusinessDetailDrawer';
import { getVendorBookingDisplayStatus } from '@/lib/bookingHelpers';
import { localVendorApi } from '@/api/vendor';
import { getActiveQueryScope } from '@/lib/queryScope';
import type { VendorFinanceScope } from '@/lib/vendorFinanceScope';
import { confirmsVendorBookingAction,reviewVendorBookingAction,currentVendorBookingReservation, reviewVendorBookingReservation, sameVendorBookingReservationReview } from '@/lib/vendorBookingReview';
import { formatDate, formatDateRange, formatMinorCurrency, getInitials } from '@/lib/formatters';
import { showToast } from '@/stores/toast.store';
import type { BookingRequest } from '@/types/local.types';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import {
  FilterBar,
  PageHeader,
  ResponsiveDataView,
  type ResponsiveColumn,
} from '@/design-system/components/CompactShellPrimitives';
import { RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
import { Input } from '@/design-system/components/Input';
import { Modal } from '@/design-system/components/Modal';
import { ScrollableTabs } from '@/design-system/components/SegmentedControl';
import { KpiStrip, type KpiStripItem } from '@/design-system/components/StatCard';
import { Typography } from '@/design-system/components/Typography';

type BookingInboxTab = 'NEW' | 'ACCEPTED' | 'PAST';
const PAGE_SIZE = 20;

function getStatusVariant(status: string) {
  if (['ACCEPTED', 'CONFIRMED', 'COMPLETED'].includes(status)) return 'success' as const;
  if (['DECLINED', 'CANCELLED', 'EXPIRED'].includes(status)) return 'danger' as const;
  if (['REQUESTED', 'PENDING'].includes(status)) return 'warning' as const;
  return 'neutral' as const;
}

function getStatusLabel(status: string) {
  return status.toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function getReadableValue(value?: string | null) {
  if (!value) return '—';
  return value.toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatBookingTime(booking: BookingRequest) {
  const requestedTime = booking.requestedDates?.time;
  const requestedTimeMatch = requestedTime?.match(/^(\d{1,2}):(\d{2})/);
  if (requestedTimeMatch) {
    const time = new Date(2000, 0, 1, Number(requestedTimeMatch[1]), Number(requestedTimeMatch[2]));
    return time.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  }
  if (requestedTime) return requestedTime;

  const startAt = booking.startAt || booking.reservation?.startAt;
  if (!startAt) return 'Not provided';
  const date = new Date(startAt);
  return Number.isNaN(date.getTime())
    ? startAt
    : date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

function formatBookingDateTime(value?: string | null) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return `${formatDate(value)} · ${date.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  })}`;
}

function formatDetailValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (Array.isArray(value)) return value.map(formatDetailValue).join(', ');
  return JSON.stringify(value);
}

export default function VendorBookingsPage() {
  const session=useVendorFinanceSession();
  if(session.isLoading)return <Skeleton height={240}/>;
  if(!session.scope)return <RetryErrorState title="Vendor booking access unavailable" message="Verify the current vendor account and region." isRetrying={session.isFetching} onRetry={()=>void session.refetch()}/>;
  return <ScopedVendorBookingsPage key={JSON.stringify(session.scope)} scope={session.scope}/>;
}
function ScopedVendorBookingsPage({scope}:{scope:VendorFinanceScope}) {
  const router = useRouter();
  const [tab, setTab] = useState<BookingInboxTab>('NEW');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(null);
  const [declineRequestId, setDeclineRequestId] = useState<string | null>(null);
  const [declineReason, setDeclineReason] = useState('');
  const [declineError, setDeclineError] = useState<string | null>(null);
  const [reviewingReservation,setReviewingReservation]=useState(false);
  const [reviewingAction,setReviewingAction]=useState(false);
  const receipts=useRef(new Map<string,string>());
  const mounted=useRef(false),selectedIdRef=useRef<string|null>(null),reviewController=useRef<AbortController|null>(null);
  useLayoutEffect(()=>{mounted.current=true;return ()=>{mounted.current=false;reviewController.current?.abort();};},[]);
  useLayoutEffect(()=>{selectedIdRef.current=selectedBookingId;return ()=>reviewController.current?.abort();},[selectedBookingId]);
  const scopeCurrent=()=>{const active=getActiveQueryScope();return mounted.current&&active.userId===scope.userId&&active.region===scope.region;};
  const debouncedSearch = useDebouncedValue(search.trim(), 250);

  const statusGroup =
    tab === 'NEW' ? 'new' : tab === 'ACCEPTED' ? 'upcoming' : 'past';
  const {
    data: bookingsPage,
    isLoading,
    isError,
    isFetching,
    refetch,
  } = useVendorBookingRequestsPaged({
    statusGroup,
    search: debouncedSearch || undefined,
    page,
    limit: PAGE_SIZE,
    enabled: true,scope,
  });
  const bookings = bookingsPage?.items ?? [];
  const pagination = bookingsPage?.pagination;
  const serverCounts = bookingsPage?.counts;

  const detailQuery = useVendorBookingDetail(
    selectedBookingId || undefined,
    Boolean(selectedBookingId),scope,
  );
  const updateStatus = useUpdateBookingRequestStatus(scope);

  const counts = {
    new: serverCounts?.new ?? (tab === 'NEW' && !debouncedSearch ? pagination?.total : undefined),
    upcoming: serverCounts?.upcoming ?? (tab === 'ACCEPTED' && !debouncedSearch ? pagination?.total : undefined),
    past: serverCounts?.past ?? (tab === 'PAST' && !debouncedSearch ? pagination?.total : undefined),
  };

  const totalItems = pagination?.total ?? bookings.length;
  const totalPages = Math.max(1, pagination?.totalPages ?? Math.ceil(totalItems / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pagedBookings = bookings;

  const selectedBooking = !detailQuery.isError&&!detailQuery.isFetching&&detailQuery.data?.id===selectedBookingId?detailQuery.data:null;

  const breakdown = selectedBooking?.priceBreakdown;
  const breakdownCurrency = breakdown?.currency || selectedBooking?.currency || 'INR';
  const priceBreakdownRows: Array<{ label: string; value: string }> = breakdown
    ? [
        {
          label: `Unit price · ${breakdown.unitLabel}`,
          value: formatMinorCurrency(breakdown.unitPriceMinor, breakdownCurrency),
        },
        {
          label: 'Quantity',
          value: `${breakdown.unitsCount} ${breakdown.unitLabel}${breakdown.unitsCount === 1 ? '' : 's'}`,
        },
        {
          label: 'Duration',
          value: `${breakdown.durationCount} ${breakdown.durationLabel}`,
        },
        { label: 'Subtotal', value: formatMinorCurrency(breakdown.subtotalMinor, breakdownCurrency) },
        { label: 'Tax', value: formatMinorCurrency(breakdown.taxMinor, breakdownCurrency) },
        {
          label: 'Discount',
          value: formatMinorCurrency(-breakdown.discountMinor, breakdownCurrency),
        },
        ...(breakdown.platformFeeMinor !== undefined
          ? [{ label: 'Platform fee', value: formatMinorCurrency(breakdown.platformFeeMinor, breakdownCurrency) }]
          : []),
        ...(breakdown.commissionMinor !== undefined
          ? [{ label: 'Commission', value: formatMinorCurrency(breakdown.commissionMinor, breakdownCurrency) }]
          : []),
        ...(breakdown.convenienceFeeMinor !== undefined
          ? [{ label: 'Convenience fee', value: formatMinorCurrency(breakdown.convenienceFeeMinor, breakdownCurrency) }]
          : []),
        ...(breakdown.gatewayFeeMinor !== undefined
          ? [{ label: 'Gateway fee', value: formatMinorCurrency(breakdown.gatewayFeeMinor, breakdownCurrency) }]
          : []),
        ...(breakdown.travelerPaysMinor !== undefined
          ? [{ label: 'Traveler pays', value: formatMinorCurrency(breakdown.travelerPaysMinor, breakdownCurrency) }]
          : []),
        ...(breakdown.hostReceivesMinor !== undefined
          ? [{ label: 'Host receives', value: formatMinorCurrency(breakdown.hostReceivesMinor, breakdownCurrency) }]
          : []),
      ]
    : [];

  const bookingActivity = [
    ...(selectedBooking?.statusHistory ?? []).map((entry) => ({
      ...entry,
      source: 'Request',
    })),
    ...(selectedBooking?.reservation?.statusHistory ?? []).map((entry) => ({
      ...entry,
      source: 'Reservation',
    })),
  ].sort(
    (first, second) =>
      new Date(first.timestamp).getTime() - new Date(second.timestamp).getTime(),
  );

  const technicalReferences: Array<[string, string | null | undefined]> = selectedBooking
    ? [
        ['Request ID', selectedBooking.id],
        ['Reservation ID', selectedBooking.reservation?.id],
        ['Listing ID', selectedBooking.businessId],
        ['Service ID', selectedBooking.serviceId],
        ['Region', selectedBooking.regionCode || selectedBooking.reservation?.regionCode],
        ['Trip ID', selectedBooking.tripId || selectedBooking.requestedDates?.tripId],
      ]
    : [];

  const reviewAndSubmit=async(seen:BookingRequest,status:'ACCEPTED'|'DECLINED',reason?:string)=>{
    if(!scopeCurrent()||reviewController.current||selectedBooking?.id!==seen.id)return;
    const controller=new AbortController();reviewController.current=controller;setReviewingAction(true);
    const current=()=>scopeCurrent()&&!controller.signal.aborted&&selectedIdRef.current===seen.id;
    const options={signal:controller.signal,regionCode:scope.region};
    try {
      const fresh=await localVendorApi.getBookingRequestDetail(seen.id,options);
      if(!current())return;
      const review=reviewVendorBookingAction(seen,fresh,scope,seen.id,status);
      if(!review)throw new Error('Booking changed or is unavailable. Review the refreshed request before deciding.');
      const fingerprint=JSON.stringify([scope,review,status,reason??'']);
      if(!receipts.current.has(fingerprint))receipts.current.set(fingerprint,crypto.randomUUID());
      const ack=await updateStatus.mutateAsync({requestId:seen.id,status,rejectionReason:reason,
        reviewedScope:scope,idempotencyKey:receipts.current.get(fingerprint)!,expectedStatus:review.expectedStatus,expectedVersion:review.expectedVersion});
      if(!current())return;
      const expected=status==='ACCEPTED'?'accepted':'declined';
      const readback=await localVendorApi.getBookingRequestDetail(seen.id,options);
      if(!current())return;
      if(!confirmsVendorBookingAction(ack,review,expected)||!confirmsVendorBookingAction(readback,review,expected,scope))
        throw new Error('Decision not confirmed. Review current booking before retrying.');
      receipts.current.delete(fingerprint);showToast.success('Decision confirmed',`Booking request ${expected}.`);
      setDeclineRequestId(null);setDeclineReason('');setDeclineError(null);setSelectedBookingId(null);void refetch();
    }catch(error){
      if(current()){
        const message=error instanceof Error?error.message:'Booking action not confirmed.';
        setDeclineError(message);showToast.warning('Review current request',message);
        void detailQuery.refetch();void refetch();
      }
    }finally{
      if(reviewController.current===controller){reviewController.current=null;if(mounted.current)setReviewingAction(false);}
    }
  };
  const handleAction=(requestId:string,status:'ACCEPTED'|'DECLINED')=>{
    if(!scopeCurrent()||selectedBooking?.id!==requestId||reviewController.current)return;
    if(status==='DECLINED'){setDeclineReason('');setDeclineError(null);setDeclineRequestId(requestId);return;}
    void reviewAndSubmit(selectedBooking,status);
  };
  const handleConfirmDecline=(e:React.FormEvent)=>{
    e.preventDefault();
    if(!declineRequestId||selectedBooking?.id!==declineRequestId||reviewingAction)return;
    setDeclineError(null);void reviewAndSubmit(selectedBooking,'DECLINED',declineReason.trim()||undefined);
  };

  const handleReviewReservation = async (booking:BookingRequest) => {
    if(!scopeCurrent()||reviewController.current||selectedBooking?.id!==booking.id)return;
    const review=reviewVendorBookingReservation({success:true,data:booking},scope,booking.id);
    if(!review){showToast.warning('Reservation review unavailable','The current reservation could not be verified.');return;}
    const controller=new AbortController();
    reviewController.current=controller;setReviewingReservation(true);
    const current=()=>scopeCurrent()&&!controller.signal.aborted&&selectedIdRef.current===booking.id;
    const options={signal:controller.signal,regionCode:scope.region};
    try{
      // Fresh owned booking and independent reservation read; never complete
      // a reservation using an inbox summary or booking request ID.
      const live=await localVendorApi.getBookingRequestDetail(booking.id,options);
      if(!current())return;
      const fresh=reviewVendorBookingReservation(live,scope,booking.id);
      if(!sameVendorBookingReservationReview(review,fresh)){
        showToast.warning('Reservation review unavailable','The current booking or reservation changed. Refresh and review it.');
        void detailQuery.refetch();return;
      }
      const read=await localVendorApi.getReservationDetail(review.reservation.id,options);
      if(!current())return;
      const reservation=currentVendorBookingReservation(read,review);
      if(!reservation){showToast.warning('Reservation review unavailable','The exact current reservation could not be verified.');return;}
      const query=new URLSearchParams({reservationId:reservation.id});
      router.push(`/vendor/businesses/${encodeURIComponent(reservation.businessId)}/reservations?${query.toString()}`);
    }catch(error){
      if(current())showToast.fromError(error,'Reservation review unavailable');
    }finally{
      if(reviewController.current===controller){
        reviewController.current=null;
        if(mounted.current)setReviewingReservation(false);
      }
    }
  };

  const renderBookingActions = (booking: BookingRequest) => {
    const status = String(booking.status || 'REQUESTED').toUpperCase();
    const isPending = status === 'REQUESTED' || status === 'PENDING';
    const reservationReview=reviewVendorBookingReservation({success:true,data:booking},scope,booking.id);
    const canReview=status==='ACCEPTED'||status==='CONFIRMED';

    return (
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => router.push(`/vendor/businesses/${booking.businessId}`)}
        >
          Manage venue
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => router.push('/vendor/inbox')}
        >
          Message
        </Button>
        {reservationReview ? (
          <Button variant="secondary" size="sm" isLoading={reviewingReservation} disabled={reviewingReservation}
            onClick={()=>void handleReviewReservation(booking)}>
            Review reservation
          </Button>
        ) : canReview ? <span className="text-xs text-muted">Current reservation unavailable for completion.</span> : null}
        {isPending ? (
          <>
            <Button
              variant="danger"
              size="sm"
              isLoading={updateStatus.isPending||reviewingAction}
              onClick={() => handleAction(booking.id, 'DECLINED')}
            >
              Decline
            </Button>
            <Button
              variant="primary"
              size="sm"
              isLoading={updateStatus.isPending||reviewingAction}
              onClick={() => handleAction(booking.id, 'ACCEPTED')}
            >
              Accept
            </Button>
          </>
        ) : null}
      </div>
    );
  };

  const kpis = useMemo<KpiStripItem[]>(
    () => [
      {
        label: 'New Requests',
        value: counts.new??'—',
        tone: (counts.new??0) > 0 ? 'warning' : 'neutral',
      },
      {
        label: 'Upcoming',
        value: counts.upcoming??'—',
        tone: 'success',
      },
      {
        label: 'Archived',
        value: counts.past??'—',
        tone: 'neutral',
      },
    ],
    [counts.new, counts.upcoming, counts.past],
  );

  const columns = useMemo<ResponsiveColumn<BookingRequest>[]>(
    () => [
      {
        key: 'guest',
        header: 'Guest',
        renderCell: (booking) => (
          <div className="min-w-0">
            <Typography variant="body" weight="semibold" color="textPrimary">
              {booking.travelerName || 'Traveler'}
            </Typography>
            <Typography variant="caption" color="textSecondary">
              #{booking.bookingReference || booking.id.slice(-6)}
            </Typography>
          </div>
        ),
      },
      {
        key: 'venue',
        header: 'Venue',
        renderCell: (booking) => {
          const businessName =
            booking.businessName ||
            booking.business?.name ||
            booking.business?.businessName ||
            'Venue booking';
          return (
            <div className="min-w-0">
              <Typography variant="body" weight="medium" color="textPrimary" className="truncate">
                {businessName}
              </Typography>
              <Typography variant="caption" color="textSecondary" className="truncate">
                {booking.serviceName ||
                  booking.service?.serviceName ||
                  booking.bookingType ||
                  'Reservation'}
              </Typography>
            </div>
          );
        },
      },
      {
        key: 'stay',
        header: 'Dates',
        renderCell: (booking) => (
          <span className="whitespace-nowrap text-xs">
            {formatDateRange(booking.checkInDate || booking.bookingDate, booking.checkOutDate)}
          </span>
        ),
      },
      {
        key: 'guests',
        header: 'Guests',
        hideBelowLg: true,
        renderCell: (booking) => (
          <span className="tabular-nums text-xs">{booking.guestCount ?? 1}</span>
        ),
      },
      {
        key: 'total',
        header: 'Total',
        align: 'right',
        renderCell: (booking) => (
          <span className="whitespace-nowrap text-xs font-semibold tabular-nums">
            {formatMinorCurrency(booking.priceSnapshotMinor ?? 0, booking.currency || 'INR')}
          </span>
        ),
      },
      {
        key: 'status',
        header: 'Status',
        renderCell: (booking) => {
          const st = getVendorBookingDisplayStatus(booking).toUpperCase();
          return (
            <Badge variant={getStatusVariant(st)} size="sm">
              {getStatusLabel(st)}
            </Badge>
          );
        },
      },
    ],
    [],
  );

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Reservations"
        title="Booking Inbox"
        subtitle="Review guest requests, upcoming stays, and completed bookings."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={()=>router.push('/vendor/bookings/handovers')}>Daily handover</Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void refetch()}
              leftIcon={<AppIcon name="refresh-cw" size={14} />}
            >
              Refresh
            </Button>
          </div>
        }
      />

      <KpiStrip
        items={kpis}
        columnsClass="grid-cols-3"
        ariaLabel="Booking inbox counts"
      />

      <ScrollableTabs<BookingInboxTab>
        tabs={[
          { key: 'NEW', label: `New · ${counts.new??'—'}` },
          { key: 'ACCEPTED', label: `Upcoming · ${counts.upcoming??'—'}` },
          { key: 'PAST', label: `Past · ${counts.past??'—'}` },
        ]}
        activeKey={tab}
        onChange={(nextTab) => {
          setTab(nextTab);
          setPage(1);
          setSelectedBookingId(null);
        }}
      />

      <FilterBar
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
          setSelectedBookingId(null);
        }}
        searchPlaceholder="Search guest, venue, or booking ref..."
      />

      {isError ? (
        <RetryErrorState
          title="Could not load booking requests"
          message="Your booking inbox is unavailable right now. Please retry."
          isRetrying={isFetching}
          onRetry={() => void refetch()}
        />
      ) : (
      <ResponsiveDataView<BookingRequest>
        items={pagedBookings}
        getRowKey={(b) => b.id}
        columns={columns}
        onRowClick={(booking) => setSelectedBookingId(booking.id)}
        isLoading={isLoading && bookings.length === 0}
        onRetry={() => void refetch()}
        tableAriaLabel="Vendor bookings list"
        emptyState={{
          icon: 'calendar',
          title: search ? 'No matching bookings' : 'No bookings in this view',
          description: search
            ? 'Try another guest name, venue, or booking reference.'
            : 'Booking requests matching this stage will appear here automatically.',
        }}
        pagination={
          totalPages > 1
            ? {
                page: currentPage,
                totalPages,
                totalItems,
                onPageChange: setPage,
              }
            : undefined
        }
        renderMobileRow={(booking) => {
          const st = getVendorBookingDisplayStatus(booking).toUpperCase();
          const businessName =
            booking.businessName ||
            booking.business?.name ||
            booking.business?.businessName ||
            'Venue booking';
          return {
            title: booking.travelerName || 'Traveler',
            subtitle: `${businessName} · #${booking.bookingReference || booking.id.slice(-6)}`,
            meta: `${formatDateRange(booking.checkInDate || booking.bookingDate, booking.checkOutDate)} · ${formatMinorCurrency(booking.priceSnapshotMinor ?? 0, booking.currency || 'INR')}`,
            status: (
              <Badge variant={getStatusVariant(st)} size="sm">
                {getStatusLabel(st)}
              </Badge>
            ),
          };
        }}
      />
      )}

      {selectedBookingId&&!selectedBooking?(
        <BusinessDetailDrawer eyebrow="Booking details" title="Current booking details" subtitle="Verify current record" onClose={()=>setSelectedBookingId(null)}
          footer={<Button variant="outline" size="sm" onClick={()=>setSelectedBookingId(null)}>Close</Button>}>
          {detailQuery.isLoading||detailQuery.isFetching?<Skeleton height={160}/>:<RetryErrorState title="Booking details unavailable" message="The current booking or vendor scope could not be verified." isRetrying={detailQuery.isFetching} onRetry={()=>void detailQuery.refetch()}/>}
        </BusinessDetailDrawer>
      ):null}
      {selectedBooking ? (
        <BusinessDetailDrawer
          eyebrow="Booking details"
          title={selectedBooking.travelerName || 'Traveler'}
          subtitle={`Ref #${selectedBooking.bookingReference || selectedBooking.id.slice(-6)} · ${
            selectedBooking.businessName ||
            selectedBooking.business?.name ||
            selectedBooking.business?.businessName ||
            'Venue booking'
          }`}
          onClose={() => setSelectedBookingId(null)}
          headerActions={
            <Badge
              variant={getStatusVariant(getVendorBookingDisplayStatus(selectedBooking).toUpperCase())}
              size="sm"
            >
              {getStatusLabel(getVendorBookingDisplayStatus(selectedBooking).toUpperCase())}
            </Badge>
          }
          footer={renderBookingActions(selectedBooking)}
        >
          {detailQuery.isFetching && !detailQuery.data ? (
            <div className="space-y-3">
              <Skeleton height={80} />
              <Skeleton height={160} />
            </div>
          ) : (
            <div className="space-y-4">
              <section
                className="flex flex-wrap items-start justify-between gap-3 rounded-xl border p-4"
                style={{
                  borderColor: 'var(--token-semantic-colors-border-subtle)',
                  backgroundColor: 'var(--token-semantic-colors-surface-background)',
                }}
              >
                <div className="flex min-w-0 items-start gap-3">
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg"
                    style={{
                      backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
                      color: 'var(--token-semantic-colors-interaction-primary-default)',
                    }}
                  >
                    <AppIcon name="briefcase" size={18} />
                  </span>
                  <div className="min-w-0">
                    <Typography variant="caption" color="textSecondary" weight="semibold">
                      LISTING
                    </Typography>
                    <h3 className="mt-0.5 text-base font-bold text-primary">
                      {selectedBooking.businessName ||
                        selectedBooking.business?.name ||
                        selectedBooking.business?.businessName ||
                        'Venue booking'}
                    </h3>
                    <p className="text-xs text-secondary">
                      {selectedBooking.serviceName ||
                        selectedBooking.service?.serviceName ||
                        selectedBooking.bookingType ||
                        'Reservation'}
                    </p>
                    {selectedBooking.business?.city ||
                    selectedBooking.reservation?.businessCity ||
                    selectedBooking.reservation?.businessAddress ? (
                      <p className="mt-1 flex items-center gap-1.5 text-xs text-tertiary">
                        <AppIcon name="map-pin" size={12} />
                        {[
                          selectedBooking.reservation?.businessAddress,
                          selectedBooking.business?.city ||
                            selectedBooking.reservation?.businessCity,
                          selectedBooking.reservation?.businessCountry,
                        ]
                          .filter(Boolean)
                          .join(', ')}
                      </p>
                    ) : null}
                  </div>
                </div>
                <div
                  className="rounded-lg border px-3 py-2"
                  style={{
                    borderColor: 'var(--token-semantic-colors-border-subtle)',
                    backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                  }}
                >
                  <Typography variant="caption" color="textSecondary">
                    Total amount
                  </Typography>
                  <p className="text-lg font-bold tabular-nums text-primary">
                    {formatMinorCurrency(
                      selectedBooking.priceSnapshotMinor ?? 0,
                      selectedBooking.currency || 'INR',
                    )}
                  </p>
                  {selectedBooking.paymentMode ? (
                    <p className="text-xs text-secondary">
                      {selectedBooking.paymentMode.replace(/_/g, ' ').toLowerCase()}
                    </p>
                  ) : null}
                </div>
              </section>

              <div className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(260px,0.8fr)]">
                <div className="space-y-4">
                  <section>
                    <Typography variant="caption" weight="bold" color="textSecondary" className="mb-2 block">
                      RESERVATION DETAILS
                    </Typography>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {[
                        {
                          label: 'Reservation dates',
                          value: formatDateRange(
                            selectedBooking.checkInDate ||
                              selectedBooking.requestedDates?.checkIn ||
                              selectedBooking.bookingDate,
                            selectedBooking.checkOutDate ||
                              selectedBooking.requestedDates?.checkOut,
                          ),
                          icon: 'calendar',
                        },
                        {
                          label: 'Requested time',
                          value: formatBookingTime(selectedBooking),
                          icon: 'clock',
                        },
                        {
                          label: 'Party size',
                          value: `${selectedBooking.requestedDates?.partySize ?? selectedBooking.guestCount ?? selectedBooking.reservation?.partySize ?? 1} people`,
                          icon: 'users',
                        },
                        {
                          label: 'Quantity',
                          value: `${selectedBooking.requestedDates?.quantity ?? selectedBooking.unitsCount ?? selectedBooking.reservation?.quantity ?? selectedBooking.priceBreakdown?.unitsCount ?? 1} ${selectedBooking.requestedDates?.units || selectedBooking.priceBreakdown?.unitLabel || 'units'}`,
                          icon: 'home',
                        },
                        {
                          label: 'Booking type',
                          value: getReadableValue(selectedBooking.bookingType),
                          icon: 'tag',
                        },
                        {
                          label: 'Payment',
                          value: getReadableValue(
                            selectedBooking.paymentMode ||
                              selectedBooking.reservation?.paymentMode,
                          ),
                          icon: 'credit-card',
                        },
                      ].map((item) => (
                        <div
                          key={item.label}
                          className="rounded-lg border p-2.5"
                          style={{
                            borderColor: 'var(--token-semantic-colors-border-subtle)',
                            backgroundColor: 'var(--token-semantic-colors-surface-background)',
                          }}
                        >
                          <div className="flex items-center gap-1.5 text-xs text-tertiary">
                            <AppIcon name={item.icon} size={13} />
                            {item.label}
                          </div>
                          <p className="mt-1 text-xs font-semibold text-primary">{item.value}</p>
                        </div>
                      ))}
                    </div>
                  </section>

                  {selectedBooking.notes ||
                  selectedBooking.travelerNote ||
                  selectedBooking.requestedDates?.notes ? (
                    <section>
                      <Typography variant="caption" weight="bold" color="textSecondary" className="mb-1.5 block">
                        TRAVELER NOTE
                      </Typography>
                      <p
                        className="rounded-lg border p-3 text-xs leading-relaxed text-secondary"
                        style={{
                          borderColor: 'var(--token-semantic-colors-border-subtle)',
                          backgroundColor: 'var(--token-semantic-colors-surface-background)',
                        }}
                      >
                        {selectedBooking.notes ||
                          selectedBooking.travelerNote ||
                          selectedBooking.requestedDates?.notes}
                      </p>
                    </section>
                  ) : null}

                  {selectedBooking.customInputs &&
                  Object.keys(selectedBooking.customInputs).length > 0 ? (
                    <section>
                      <Typography variant="caption" weight="bold" color="textSecondary" className="mb-1.5 block">
                        ADDITIONAL ANSWERS
                      </Typography>
                      <dl
                        className="space-y-2 rounded-lg border p-3"
                        style={{
                          borderColor: 'var(--token-semantic-colors-border-subtle)',
                          backgroundColor: 'var(--token-semantic-colors-surface-background)',
                        }}
                      >
                        {Object.entries(selectedBooking.customInputs).map(([label, value]) => (
                          <div key={label} className="flex items-start justify-between gap-3 text-xs">
                            <dt className="text-secondary">{label}</dt>
                            <dd className="text-right font-medium text-primary">
                              {formatDetailValue(value)}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </section>
                  ) : null}
                </div>

                <aside className="space-y-4">
                  <section>
                    <Typography variant="caption" weight="bold" color="textSecondary" className="mb-1.5 block">
                      TRAVELER
                    </Typography>
                    <div
                      className="space-y-2.5 rounded-lg border p-3"
                      style={{
                        borderColor: 'var(--token-semantic-colors-border-subtle)',
                        backgroundColor: 'var(--token-semantic-colors-surface-background)',
                      }}
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          aria-hidden="true"
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold"
                          style={{
                            backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
                            color: 'var(--token-semantic-colors-interaction-primary-default)',
                          }}
                        >
                          {getInitials(selectedBooking.travelerName || 'Traveler')}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-primary">
                            {selectedBooking.travelerName || 'Traveler'}
                          </p>
                          <p className="text-xs text-tertiary">Booking contact</p>
                        </div>
                      </div>
                      {selectedBooking.travelerEmail ? (
                        <a
                          href={`mailto:${selectedBooking.travelerEmail}`}
                          className="flex items-center gap-2 break-all text-xs text-secondary hover:underline"
                        >
                          <AppIcon name="mail" size={14} />
                          {selectedBooking.travelerEmail}
                        </a>
                      ) : null}
                      {selectedBooking.travelerPhone ? (
                        <a
                          href={`tel:${selectedBooking.travelerPhone}`}
                          className="flex items-center gap-2 text-xs text-secondary hover:underline"
                        >
                          <AppIcon name="phone" size={14} />
                          {selectedBooking.travelerPhone}
                        </a>
                      ) : null}
                    </div>
                  </section>

                  {breakdown ? (
                    <section>
                      <Typography variant="caption" weight="bold" color="textSecondary" className="mb-1.5 block">
                        PRICE BREAKDOWN
                      </Typography>
                      <div
                        className="space-y-1.5 rounded-lg border p-3"
                        style={{
                          borderColor: 'var(--token-semantic-colors-border-subtle)',
                          backgroundColor: 'var(--token-semantic-colors-surface-background)',
                        }}
                      >
                        {priceBreakdownRows.map((line) => (
                          <div
                            key={line.label}
                            className="flex items-center justify-between gap-2 text-xs text-secondary"
                          >
                            <span>{line.label}</span>
                            <span className="text-right tabular-nums">{line.value}</span>
                          </div>
                        ))}
                        <div
                          className="flex items-center justify-between gap-2 border-t pt-2 text-xs font-bold text-primary"
                          style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                        >
                          <span>Total</span>
                          <span className="tabular-nums">
                            {formatMinorCurrency(breakdown.totalMinor, breakdownCurrency)}
                          </span>
                        </div>
                      </div>
                    </section>
                  ) : null}

                  <details
                    className="rounded-lg border"
                    style={{
                      borderColor: 'var(--token-semantic-colors-border-subtle)',
                      backgroundColor: 'var(--token-semantic-colors-surface-background)',
                    }}
                  >
                    <summary className="cursor-pointer px-3 py-2 text-xs font-semibold text-secondary">
                      Technical references
                    </summary>
                    <dl
                      className="space-y-2 border-t px-3 py-2"
                      style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                    >
                      {technicalReferences
                        .filter(([, value]) => Boolean(value))
                        .map(([label, value]) => (
                          <div key={label}>
                            <dt className="text-xs uppercase text-tertiary">{label}</dt>
                            <dd className="break-all font-mono text-xs text-secondary">{value}</dd>
                          </div>
                        ))}
                    </dl>
                  </details>

                  {bookingActivity.length ? (
                    <section>
                      <Typography variant="caption" weight="bold" color="textSecondary" className="mb-1.5 block">
                        ACTIVITY
                      </Typography>
                      <ol
                        className="space-y-2 border-l pl-3"
                        style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                      >
                        {bookingActivity.map((entry, index) => (
                          <li key={`${entry.source}-${entry.status}-${entry.timestamp}-${index}`}>
                            <p className="text-xs font-semibold text-primary">
                              {entry.source} · {getStatusLabel(entry.status)}
                            </p>
                            <p className="text-xs text-tertiary">
                              {formatBookingDateTime(entry.timestamp)} · {entry.actor}
                            </p>
                          </li>
                        ))}
                      </ol>
                    </section>
                  ) : null}
                </aside>
              </div>
            </div>
          )}
        </BusinessDetailDrawer>
      ) : null}

      <Modal
        isOpen={Boolean(declineRequestId)}
        onClose={() => {
          setDeclineRequestId(null);
          setDeclineError(null);
        }}
        title="Decline Booking Request"
        description="Share an optional note explaining why this request cannot be accommodated."
      >
        <form onSubmit={handleConfirmDecline} className="space-y-4">
          {declineError ? (
            <div
              role="alert"
              className="rounded-lg border px-3 py-2 text-xs"
              style={{
                borderColor: 'var(--token-semantic-colors-feedback-error-border)',
                backgroundColor: 'var(--token-semantic-colors-feedback-error-background)',
                color: 'var(--token-semantic-colors-feedback-error-text)',
              }}
            >
              {declineError} The request remains pending; update your note or retry.
            </div>
          ) : null}
          <Input
            label="Reason (Optional)"
            placeholder="e.g. Room maintenance on requested dates"
            value={declineReason}
            onChangeText={(value) => {
              setDeclineReason(value);
              if (declineError) setDeclineError(null);
            }}
          />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setDeclineRequestId(null);
                setDeclineError(null);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" variant="danger" isLoading={updateStatus.isPending||reviewingAction}>
              Confirm Decline
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
