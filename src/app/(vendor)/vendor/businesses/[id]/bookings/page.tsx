'use client';

import React, { use, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { vendorApi } from '@/api/vendor';
import { useAuth } from '@/features/auth/AuthContext';
import { useRegionStore } from '@/stores/region.store';
import { getActiveQueryScope, type QueryScope } from '@/lib/queryScope';
import type { BookingRequest } from '@/types/api';
import { BusinessDetailDrawer } from '@/features/vendor/BusinessDetailDrawer';
import { BusinessNavTabs } from '@/features/vendor/BusinessNavTabs';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card, CardContent } from '@/design-system/components/Card';
import { PageHeader } from '@/design-system/components/CompactShellPrimitives';
import { EmptyState, RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
import { Modal } from '@/design-system/components/Modal';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/design-system/components/Table';
import { formatDate, formatDateRange, formatMinorCurrency } from '@/lib/formatters';
import { showToast } from '@/stores/toast.store';

const BOOKING_FILTERS = ['ALL', 'REQUESTED', 'ACCEPTED', 'DECLINED', 'CANCELLED', 'EXPIRED', 'COMPLETED'] as const;
type BookingFilter = (typeof BOOKING_FILTERS)[number];

const DECLINE_PRESETS = [
  'Fully booked for this date/time',
  'Scheduled maintenance or private buyout',
  'Service temporarily unavailable on requested dates',
  'Travel party size exceeds capacity',
];

function getStatus(booking: BookingRequest) {
  return String(booking.status || 'UNKNOWN').trim().toUpperCase() || 'UNKNOWN';
}

function getStatusVariant(status: string) {
  if (['ACCEPTED', 'CONFIRMED', 'COMPLETED'].includes(status)) return 'success' as const;
  if (['DECLINED', 'REJECTED', 'CANCELLED', 'EXPIRED'].includes(status)) return 'danger' as const;
  if (status === 'REQUESTED' || status === 'PENDING') return 'warning' as const;
  return 'neutral' as const;
}

function getTravelerName(booking: BookingRequest) {
  return (
    booking.travelerName ||
    booking.travelerEmail ||
    (booking.travelerHash
      ? `Traveler ${booking.travelerHash.slice(-6)}`
      : `Traveler ${String(booking.id || '').slice(-6) || 'Guest'}`)
  );
}

function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (Array.isArray(value)) return value.map(displayValue).join(', ');
  return JSON.stringify(value);
}

export default function BusinessBookingsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { user } = useAuth();
  const selectedRegion = useRegionStore(state => state.regionCode);
  const scope = getActiveQueryScope();
  if (!user?._id || scope.userId !== user._id || scope.region !== selectedRegion) return <Skeleton height={280} />;
  return <ScopedBusinessBookings key={JSON.stringify([scope.userId, scope.region, selectedRegion, id])} id={id} scope={scope} />;
}

function ScopedBusinessBookings({ id, scope }: { id: string; scope: QueryScope }) {
  const router = useRouter();
  const [bookings, setBookings] = useState<BookingRequest[]>([]);
  const [completedScope, setCompletedScope] = useState('');
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<BookingFilter>('ALL');
  const [page, setPage] = useState(1);
  const [totalBookings, setTotalBookings] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(null);
  const [declineTargetId, setDeclineTargetId] = useState<string | null>(null);
  const [declineReason, setDeclineReason] = useState<string>('');
  const [customReason, setCustomReason] = useState<string>('');
  const [submittingAction, setSubmittingAction] = useState(false);

  const requestScope = JSON.stringify([scope.userId, scope.region, id, page, statusFilter, refreshVersion]);
  const mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const scopeIsCurrent = () => {
    const current = getActiveQueryScope();
    return mounted.current && current.userId === scope.userId && current.region === scope.region;
  };
  const loading = completedScope !== requestScope;
  // Refresh the current scope, even if an action from an older page completes later.
  const loadBookings = () => setRefreshVersion(version => version + 1);

  useEffect(() => {
    let active = true;
    const isCurrent = () => {
      const current = getActiveQueryScope();
      return active && current.userId === scope.userId && current.region === scope.region;
    };
    vendorApi
      .getBookingRequests(id, {
        page,
        limit: 20,
        ...(statusFilter !== 'ALL' ? { status: statusFilter } : {}),
      })
      .then((res) => {
        if (!isCurrent()) return;
        const list = res.data;
        const pag = res.pagination;
        const variants: Record<BookingFilter, string[]> = {
          ALL: [], REQUESTED: ['REQUESTED','PENDING'], ACCEPTED: ['ACCEPTED','CONFIRMED'],
          DECLINED: ['DECLINED','REJECTED'], CANCELLED: ['CANCELLED','CANCELED'],
          EXPIRED: ['EXPIRED'], COMPLETED: ['COMPLETED'],
        };
        if (!Array.isArray(list) || !pag || pag.page !== page || pag.limit !== 20 ||
            !Number.isSafeInteger(pag.total) || pag.total < 0 ||
            !Number.isSafeInteger(pag.totalPages) || pag.totalPages !== Math.ceil(pag.total / 20) ||
            list.length !== Math.max(0, Math.min(20, pag.total - (page - 1) * 20)) ||
            (statusFilter !== 'ALL' && list.some(row => !variants[statusFilter].includes(getStatus(row))))) {
          throw new Error('Unverified booking response or pagination');
        }
        if (page > Math.max(1, pag.totalPages)) {
          setPage(1);
          setRefreshVersion(version => version + 1);
          return;
        }
        setError(null);
        setBookings(list);
        setTotalBookings(pag.total);
        setTotalPages(Math.max(1, pag.totalPages));
        setCompletedScope(requestScope);
      })
      .catch((loadError: unknown) => {
        console.error('Failed to load vendor bookings', loadError);
        if (!isCurrent()) return;
        setBookings([]);
        setTotalBookings(0);
        setTotalPages(1);
        setError('Could not load booking requests. Try refreshing the page.');
        setCompletedScope(requestScope);
      });
    return () => {
      active = false;
    };
  }, [id, page, statusFilter, requestScope, scope.userId, scope.region]);

  const selectedBooking = !loading ? bookings.find((booking) => booking.id === selectedBookingId) : undefined;

  const handleTransition = async (
    requestId: string,
    action: 'accept' | 'confirm' | 'complete' | 'cancel',
  ) => {
    if (!scopeIsCurrent() || loading || submittingAction) return;
    setSubmittingAction(true);
    setError(null);
    try {
      await vendorApi.reviewBookingRequest(requestId, action);
      if (!scopeIsCurrent()) return;
      const actionLabel: Record<typeof action, string> = {
        accept: 'accepted',
        confirm: 'confirmed',
        complete: 'marked complete',
        cancel: 'cancelled',
      };
      showToast.success('Booking updated', `Request ${actionLabel[action]}.`);
      loadBookings();
    } catch (actionError) {
      if (!scopeIsCurrent()) return;
      console.error(`Action ${action} failed`, actionError);
      showToast.error(
        'Could not update booking',
        actionError instanceof Error ? actionError.message : 'Please try again.',
      );
    } finally {
      if (scopeIsCurrent()) setSubmittingAction(false);
    }
  };

  const handleOpenDecline = (requestId: string) => {
    setDeclineTargetId(requestId);
    setDeclineReason(DECLINE_PRESETS[0]);
    setCustomReason('');
  };

  const handleConfirmDecline = async () => {
    if (!declineTargetId || !scopeIsCurrent() || loading || submittingAction) return;
    setSubmittingAction(true);
    try {
      const reason = declineReason === 'Other' ? customReason.trim() : declineReason;
      await vendorApi.declineBookingRequest(declineTargetId, reason || 'Dates unavailable');
      if (!scopeIsCurrent()) return;
      setDeclineTargetId(null);
      setSelectedBookingId(null);
      showToast.info('Request declined', 'The traveler has been notified.');
      loadBookings();
    } catch (declineError) {
      if (!scopeIsCurrent()) return;
      console.error('Decline action failed', declineError);
      showToast.error(
        'Could not decline booking',
        declineError instanceof Error ? declineError.message : 'Please try again.',
      );
    } finally {
      if (scopeIsCurrent()) setSubmittingAction(false);
    }
  };

  const selectedStatus = selectedBooking ? getStatus(selectedBooking) : '';
  const bookingActions = selectedBooking ? (
    <>
      {selectedStatus === 'REQUESTED' || selectedStatus === 'PENDING' ? (
        <>
          <Button
            variant="outline"
            size="sm"
            disabled={submittingAction}
            onClick={() => handleOpenDecline(selectedBooking.id)}
          >
            Decline
          </Button>
          <Button
            variant="primary"
            size="sm"
            isLoading={submittingAction}
            onClick={() => void handleTransition(selectedBooking.id, 'accept')}
          >
            Accept request
          </Button>
        </>
      ) : null}
      {selectedStatus === 'ACCEPTED' ? (
        <>
          <Button
            variant="outline"
            size="sm"
            disabled={submittingAction}
            onClick={() => void handleTransition(selectedBooking.id, 'cancel')}
          >
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            isLoading={submittingAction}
            onClick={() => void handleTransition(selectedBooking.id, 'confirm')}
          >
            Confirm &amp; issue pass
          </Button>
        </>
      ) : null}
      {selectedStatus === 'CONFIRMED' ? (
        <Button
          variant="primary"
          size="sm"
          isLoading={submittingAction}
          onClick={() => void handleTransition(selectedBooking.id, 'complete')}
        >
          Mark completed
        </Button>
      ) : null}
    </>
  ) : null;

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <PageHeader
        pattern
        eyebrow="Customer Requests"
        title="Booking Requests"
        subtitle="Review customer details and booking requirements before responding."
        backLabel="Businesses"
        onBack={() => router.push('/vendor')}
        actions={
          <Button variant="outline" size="sm" onClick={() => void loadBookings()} isLoading={loading}>
            <AppIcon name="refresh-cw" size={14} />
            Refresh
          </Button>
        }
      />

      <BusinessNavTabs businessId={id} activeTab="bookings" />

      <div className="flex flex-wrap items-center gap-2">
        {BOOKING_FILTERS.map((filter) => (
          <button
            key={filter}
            type="button"
            onClick={() => {
              setStatusFilter(filter);
              setPage(1);
              setRefreshVersion(version => version + 1);
              setSelectedBookingId(null);
              setDeclineTargetId(null);
            }}
            aria-pressed={statusFilter === filter}
            className="rounded-full border px-3 py-1.5 text-xs font-semibold"
            style={{
              backgroundColor:
                statusFilter === filter
                  ? 'var(--token-semantic-colors-interaction-primary-default)'
                  : 'var(--token-semantic-colors-surface-raised)',
              borderColor:
                statusFilter === filter
                  ? 'var(--token-semantic-colors-interaction-primary-default)'
                  : 'var(--token-semantic-colors-border-default)',
              color:
                statusFilter === filter
                  ? 'var(--token-semantic-colors-interaction-on-primary)'
                  : 'var(--token-semantic-colors-text-secondary)',
            }}
          >
            {filter === 'ALL' ? 'All requests' : filter.toLowerCase()}
            {statusFilter === filter && !loading && !error ? (
              <span className="ml-1 tabular-nums">{totalBookings}</span>
            ) : null}
          </button>
        ))}
      </div>

      {loading ? (
        <Skeleton height={280} />
      ) : error ? (
        <RetryErrorState
          title="Could not load booking requests"
          message={error}
          isRetrying={loading}
          onRetry={loadBookings}
        />
      ) : bookings.length === 0 ? (
        <Card variant="outlined">
          <CardContent className="py-10 text-center">
            <EmptyState
              icon="calendar"
              title="No booking requests in this status"
              description="New customer requests will appear here with their guest count, dates, and contact details."
            />
          </CardContent>
        </Card>
      ) : (
        <div>
          <Table className="min-w-[760px]">
            <TableHeader>
              <TableRow>
                <TableHead className="!h-9 !px-3 !py-2 text-[10px] uppercase tracking-wider">Customer / reference</TableHead>
                <TableHead className="!h-9 !px-3 !py-2 text-[10px] uppercase tracking-wider">Service</TableHead>
                <TableHead className="!h-9 !px-3 !py-2 text-[10px] uppercase tracking-wider">Dates</TableHead>
                <TableHead className="!h-9 !px-3 !py-2 text-[10px] uppercase tracking-wider">Party</TableHead>
                <TableHead className="!h-9 !px-3 !py-2 text-right text-[10px] uppercase tracking-wider">Total</TableHead>
                <TableHead className="!h-9 !px-3 !py-2 text-[10px] uppercase tracking-wider">Status</TableHead>
                <TableHead className="!h-9 !px-2 !py-2"><span className="sr-only">View details</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {bookings.map((booking) => (
                <TableRow
                  key={booking.id}
                  tabIndex={0}
                  aria-selected={selectedBookingId === booking.id}
                  onClick={() => setSelectedBookingId(booking.id)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      setSelectedBookingId(booking.id);
                    }
                  }}
                  className="cursor-pointer outline-none hover:bg-surface-muted focus-visible:ring-2 focus-visible:ring-inset"
                  style={{
                    backgroundColor:
                      selectedBookingId === booking.id
                        ? 'var(--token-semantic-colors-interaction-primary-soft)'
                        : undefined,
                  }}
                >
                  <TableCell className="!px-3 !py-2.5">
                    <p className="text-xs font-semibold text-primary">{getTravelerName(booking)}</p>
                    <p className="mt-0.5 text-[10px] text-tertiary">
                      #{booking.bookingReference || String(booking.id || '').slice(-6)}
                    </p>
                  </TableCell>
                  <TableCell className="!px-3 !py-2.5">
                    <p className="max-w-48 truncate text-xs font-medium text-primary">
                      {booking.serviceName || booking.service?.serviceName || 'Booking request'}
                    </p>
                    <p className="mt-0.5 text-[10px] capitalize text-tertiary">
                      {booking.bookingType || booking.service?.serviceType || 'Service'}
                    </p>
                  </TableCell>
                  <TableCell className="whitespace-nowrap !px-3 !py-2.5 text-xs text-secondary">
                    {formatDateRange(booking.checkInDate || booking.bookingDate, booking.checkOutDate)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap !px-3 !py-2.5 text-xs text-secondary">
                    {booking.guestCount ?? 1} guests
                  </TableCell>
                  <TableCell className="whitespace-nowrap !px-3 !py-2.5 text-right text-xs font-semibold tabular-nums">
                    {formatMinorCurrency(booking.priceSnapshotMinor ?? 0, booking.currency || 'INR')}
                  </TableCell>
                  <TableCell className="!px-3 !py-2.5">
                    <Badge variant={getStatusVariant(getStatus(booking))} size="sm">{getStatus(booking)}</Badge>
                  </TableCell>
                  <TableCell className="!px-2 !py-2.5">
                    <AppIcon name="chevron-right" size={14} color="var(--token-semantic-colors-text-tertiary)" />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 pt-2">
            <p className="text-xs text-tertiary tabular-nums">
              Showing {bookings.length} of {totalBookings} requests (page {page} of {totalPages})
            </p>
            {totalPages > 1 ? (
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page <= 1 || loading}
                  onClick={() => {
                    setSelectedBookingId(null);
                    setPage((p) => Math.max(1, p - 1));
                    setRefreshVersion(version => version + 1);
                  }}
                >
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page >= totalPages || loading}
                  onClick={() => {
                    setSelectedBookingId(null);
                    setPage((p) => Math.min(totalPages, p + 1));
                    setRefreshVersion(version => version + 1);
                  }}
                >
                  Next
                </Button>
              </div>
            ) : null}
          </div>
        </div>
      )}

      {selectedBooking ? (
        <BusinessDetailDrawer
          eyebrow={`Booking request · ${getStatus(selectedBooking)}`}
          title={getTravelerName(selectedBooking)}
          subtitle={`Ref #${selectedBooking.bookingReference || String(selectedBooking.id || '').slice(-6)}`}
          onClose={() => setSelectedBookingId(null)}
          headerActions={<Badge variant={getStatusVariant(selectedStatus)}>{getStatus(selectedBooking)}</Badge>}
          footer={bookingActions}
        >
          <div className="space-y-4">
            <section className="rounded-xl border p-3" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
              <h3 className="text-[10px] font-bold uppercase tracking-wider text-tertiary">Customer contact</h3>
              <div className="mt-2 space-y-2 text-xs">
                {selectedBooking.travelerEmail ? (
                  <a href={`mailto:${selectedBooking.travelerEmail}`} className="flex items-center gap-2 text-primary hover:underline">
                    <AppIcon name="mail" size={14} />
                    {selectedBooking.travelerEmail}
                  </a>
                ) : null}
                {selectedBooking.travelerPhone ? (
                  <a href={`tel:${selectedBooking.travelerPhone}`} className="flex items-center gap-2 text-primary hover:underline">
                    <AppIcon name="phone" size={14} />
                    {selectedBooking.travelerPhone}
                  </a>
                ) : null}
                {!selectedBooking.travelerName && !selectedBooking.travelerEmail && !selectedBooking.travelerPhone ? (
                  <p className="text-secondary">Customer contact details were not shared for this request.</p>
                ) : null}
              </div>
            </section>

            <section>
              <h3 className="mb-2 text-[10px] font-bold uppercase tracking-wider text-tertiary">Booking details</h3>
              <dl className="grid grid-cols-2 gap-2">
                {[
                  ['Service', selectedBooking.serviceName || selectedBooking.service?.serviceName || '—'],
                  ['Category', selectedBooking.bookingType || selectedBooking.service?.serviceType || '—'],
                  ['Dates', formatDateRange(selectedBooking.checkInDate || selectedBooking.bookingDate, selectedBooking.checkOutDate)],
                  ['Start time', selectedBooking.startAt ? formatDate(selectedBooking.startAt) : '—'],
                  ['Guests', String(selectedBooking.guestCount ?? 1)],
                  ['Units', String(selectedBooking.unitsCount ?? 1)],
                  ['Requested', formatDate(selectedBooking.createdAt)],
                  ['Payment', selectedBooking.paymentMode?.replace(/_/g, ' ').toLowerCase() || '—'],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-lg border p-3" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
                    <dt className="text-[10px] uppercase tracking-wide text-tertiary">{label}</dt>
                    <dd className="mt-1 text-xs font-semibold text-primary">{value}</dd>
                  </div>
                ))}
              </dl>
            </section>

            <section>
              <h3 className="mb-2 text-[10px] font-bold uppercase tracking-wider text-tertiary">Customer request</h3>
              <p className="whitespace-pre-wrap rounded-xl border p-3 text-sm leading-relaxed text-primary"
                style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
                {selectedBooking.notes || selectedBooking.travelerNote || selectedBooking.requestedDates?.notes || 'No note was included with this request.'}
              </p>
            </section>

            {selectedBooking.customInputs && Object.keys(selectedBooking.customInputs).length > 0 ? (
              <section>
                <h3 className="mb-2 text-[10px] font-bold uppercase tracking-wider text-tertiary">Additional answers</h3>
                <dl className="space-y-2 rounded-xl border p-3" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
                  {Object.entries(selectedBooking.customInputs).map(([label, value]) => (
                    <div key={label} className="flex items-start justify-between gap-4 text-xs">
                      <dt className="text-secondary">{label}</dt>
                      <dd className="text-right font-medium text-primary">{displayValue(value)}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ) : null}

            <section className="rounded-xl border p-3" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-secondary">Booking total</span>
                <span className="text-base font-bold tabular-nums text-primary">
                  {formatMinorCurrency(selectedBooking.priceSnapshotMinor ?? 0, selectedBooking.currency || 'INR')}
                </span>
              </div>
              {selectedBooking.priceBreakdown ? (
                <dl className="mt-3 space-y-1.5 border-t pt-2 text-xs" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
                  {[
                    ['Subtotal', selectedBooking.priceBreakdown.subtotalMinor],
                    ['Tax', selectedBooking.priceBreakdown.taxMinor],
                    ['Discount', -selectedBooking.priceBreakdown.discountMinor],
                    ['Platform fee', selectedBooking.priceBreakdown.platformFeeMinor],
                  ].map(([label, amount]) => (
                    <div key={String(label)} className="flex justify-between gap-3">
                      <dt className="text-secondary">{label}</dt>
                      <dd className="font-medium text-primary">
                        {amount === undefined ? '—' : formatMinorCurrency(Number(amount), selectedBooking.currency || 'INR')}
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : null}
            </section>

            {selectedBooking.rejectionReason || selectedBooking.cancellationReason ? (
              <section className="rounded-xl border p-3"
                style={{
                  borderColor: 'var(--token-semantic-colors-feedback-error-border)',
                  backgroundColor: 'var(--token-semantic-colors-feedback-error-background)',
                }}>
                <h3 className="text-[10px] font-bold uppercase tracking-wider text-error">Status note</h3>
                <p className="mt-1 text-xs text-primary">
                  {selectedBooking.rejectionReason || selectedBooking.cancellationReason}
                </p>
              </section>
            ) : null}

            {selectedBooking.statusHistory?.length ? (
              <section>
                <h3 className="mb-2 text-[10px] font-bold uppercase tracking-wider text-tertiary">Request history</h3>
                <ol className="space-y-3 border-l pl-3" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
                  {[...selectedBooking.statusHistory].reverse().map((entry, index) => (
                    <li key={`${entry.timestamp}-${index}`} className="relative">
                      <p className="text-xs font-semibold text-primary">{entry.status}</p>
                      <p className="mt-0.5 text-[10px] text-tertiary">
                        {entry.actor} · {formatDate(entry.timestamp)}
                      </p>
                      {entry.reason ? <p className="mt-1 text-xs text-secondary">{entry.reason}</p> : null}
                    </li>
                  ))}
                </ol>
              </section>
            ) : null}
          </div>
        </BusinessDetailDrawer>
      ) : null}

      <Modal
        isOpen={Boolean(declineTargetId)}
        onClose={() => setDeclineTargetId(null)}
        title="Decline booking request"
        description="Select a reason so the traveler knows why the request cannot be accepted."
        maxWidth="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeclineTargetId(null)}>Cancel</Button>
            <Button variant="danger" isLoading={submittingAction} onClick={() => void handleConfirmDecline()}>
              Confirm decline
            </Button>
          </>
        }
      >
        <div className="space-y-2 text-xs">
          {DECLINE_PRESETS.map((preset) => (
            <label
              key={preset}
              className="flex cursor-pointer items-center gap-2.5 rounded-lg border p-3"
              style={{
                borderColor:
                  declineReason === preset
                    ? 'var(--token-semantic-colors-border-focus)'
                    : 'var(--token-semantic-colors-border-default)',
                backgroundColor:
                  declineReason === preset
                    ? 'var(--token-semantic-colors-interaction-primary-soft)'
                    : 'var(--token-semantic-colors-surface-raised)',
              }}
            >
              <input
                type="radio"
                name="declinePreset"
                checked={declineReason === preset}
                onChange={() => setDeclineReason(preset)}
              />
              <span>{preset}</span>
            </label>
          ))}
          <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border p-3"
            style={{
              borderColor: declineReason === 'Other'
                ? 'var(--token-semantic-colors-border-focus)'
                : 'var(--token-semantic-colors-border-default)',
            }}>
            <input
              type="radio"
              name="declinePreset"
              checked={declineReason === 'Other'}
              onChange={() => setDeclineReason('Other')}
            />
            <span>Other reason</span>
          </label>
          {declineReason === 'Other' ? (
            <textarea
              rows={3}
              placeholder="Explain why this booking cannot be accepted"
              value={customReason}
              onChange={(event) => setCustomReason(event.target.value)}
              className="w-full rounded-lg border border-default bg-surface px-3 py-2 text-xs text-primary"
            />
          ) : null}
        </div>
      </Modal>
    </div>
  );
}
