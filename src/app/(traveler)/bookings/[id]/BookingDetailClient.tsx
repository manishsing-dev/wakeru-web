'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  useBusinessDetail,
  useCancelBookingRequest,
  useCheckoutBooking,
  useOwnedBookingPaymentStatus,
  useTravelerBookingDetail,
} from '@/hooks/useLocal';
import { formatDate } from '@/lib/formatters';
import { formatBookingReason } from '@/lib/bookingDisplay';
import { localDiscoverApi } from '@/api/discover';
import { useAuth } from '@/features/auth/AuthContext';
import { useRegionStore } from '@/stores/region.store';
import { getActiveQueryScope, type QueryScope } from '@/lib/queryScope';
import { formatBookingQuote, sameHostCheckout, hasKnownCheckoutHistory, verifiedHostCheckoutAck, verifiesOwnedHostReservation, hostCheckoutReceipt, type HostCheckoutReview } from '@/lib/bookingCheckoutReview';
import { matchesOwnedBookingStatus,reviewHostWithPaymentStatus,verifiedHostReservationWithStatus } from '@/lib/ownedBookingStatus';
import { cancellationEvidence,cancellationMessage,isCancelledBooking,isCurrentPendingBooking,type CancellationEvidence } from '@/lib/bookingCancellation';
import { showConfirmDialog } from '@/stores/dialog.store';
import { showToast } from '@/stores/toast.store';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { EmptyState, RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
import { Modal } from '@/design-system/components/Modal';
import { Typography } from '@/design-system/components/Typography';
import { VenueLocationMapCard } from '@/design-system/components/VenueLocationMapCard';

const TIMELINE_STEPS = ['REQUESTED', 'ACCEPTED', 'CONFIRMED', 'COMPLETED'] as const;
const TERMINAL_NEGATIVE_STATUSES = new Set(['CANCELLED', 'DECLINED', 'REJECTED', 'EXPIRED']);

const NUMERIC_STYLE: React.CSSProperties = {
  fontFamily: 'var(--token-semantic-typography-numeric-family)',
  fontVariantNumeric: 'var(--token-semantic-typography-currency-variant)',
};

function formatStatusLabel(value: string): string {
  return value
    .replace(/[_-]+/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export function BookingDetailClient({ bookingId }: { bookingId: string }) {
  const {user}=useAuth();
  const region=useRegionStore(state=>state.regionCode);
  const scope=getActiveQueryScope();
  if(!user?._id||scope.userId!==user._id||scope.region!==region)return <Skeleton height={240}/>;
  return <ScopedBookingDetail key={JSON.stringify([scope.userId,scope.region,bookingId])} bookingId={bookingId} scope={scope}/>;
}
function ScopedBookingDetail({bookingId,scope}:{bookingId:string;scope:QueryScope}){
  const router = useRouter();
  const mounted=useRef(false),checkoutLock=useRef(false),cancelLock=useRef(false);
  useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false;};},[]);
  const scopeCurrent=()=>{const active=getActiveQueryScope();return mounted.current&&active.userId===scope.userId&&active.region===scope.region;};
  const [checkoutOpen,setCheckoutOpen]=useState(false);
  const [checkoutReview,setCheckoutReview]=useState<HostCheckoutReview|null>(null);
  const [checkoutPreparing,setCheckoutPreparing]=useState(false);
  const [checkoutUnconfirmed,setCheckoutUnconfirmed]=useState(false);
  const [cancelWorking,setCancelWorking]=useState(false);
  const [cancelUncertain,setCancelUncertain]=useState(false);
  const [refundEvidence,setRefundEvidence]=useState<CancellationEvidence|null>(null);

  const {
    data: booking,
    isLoading,
    isFetching,
    isError,
    refetch,
  } = useTravelerBookingDetail(bookingId);

  const paymentStatusQuery=useOwnedBookingPaymentStatus(bookingId);
  const { data: business } = useBusinessDetail(isError?undefined:booking?.businessId);
  const cancelMutation = useCancelBookingRequest();
  const checkoutMutation = useCheckoutBooking();

  const hasCached = Boolean(booking);

  if (isLoading && !hasCached) {
    return (
      <div className="w-full min-w-0 space-y-4">
        <Skeleton height={44} />
        <Skeleton height={156} />
        <Skeleton height={200} />
      </div>
    );
  }

  if (isError) {
    return (
      <RetryErrorState
        title="Unable to Load Booking"
        message="Could not fetch this booking detail."
        onRetry={() => void refetch()}
      />
    );
  }

  if (!booking) {
    return (
      <Card variant="outlined" padding="lg">
        <EmptyState
          icon="calendar"
          title="Booking Not Found"
          description="We could not locate this booking request."
          actionLabel="All Bookings"
          onAction={() => router.push('/bookings')}
        />
      </Card>
    );
  }

  const status = String(booking.status || 'UNKNOWN').toUpperCase();
  const isNegativeTerminal = TERMINAL_NEGATIVE_STATUSES.has(status);
  const normalizedStepStatus = status === 'PENDING' ? 'REQUESTED' : status;
  const activeStepIndex = TIMELINE_STEPS.indexOf(
    normalizedStepStatus as (typeof TIMELINE_STEPS)[number],
  );

  const quoteDisplay=formatBookingQuote(booking);
  const checkingStatus=isFetching||paymentStatusQuery.isFetching;
  const rawStatus=!checkingStatus&&!paymentStatusQuery.isError?paymentStatusQuery.data??null:null;
  const currentStatus=matchesOwnedBookingStatus(rawStatus,booking)?rawStatus:null;
  const currentReview=reviewHostWithPaymentStatus(booking,bookingId,scope.userId,currentStatus);
  const canCancel = !isFetching&&!cancelUncertain&&(status === 'REQUESTED' || status === 'PENDING');
  const canCheckout=Boolean(currentReview&&!checkoutUnconfirmed);
  const reservationId=verifiedHostReservationWithStatus(booking,bookingId,scope.userId,currentStatus);
  const needsCheckoutReview=checkoutUnconfirmed&&!reservationId||!checkingStatus&&!reservationId&&(
    hasKnownCheckoutHistory(booking)||currentStatus?.captureStatus==='pending'||currentStatus?.captureStatus==='review_required'
  );
  const refreshBookingStatus=()=>Promise.all([refetch(),paymentStatusQuery.refetch()]);
  const cancellationReason =
    (
      booking as {
        cancellationReason?: string | null;
        rejectionReason?: string | null;
        vendorNote?: string | null;
      }
    ).cancellationReason ||
    (booking as { rejectionReason?: string | null }).rejectionReason ||
    (booking as { vendorNote?: string | null }).vendorNote;
  const statusHistory = booking.statusHistory || [];
  const guestCount = booking.guestCount ?? 1;

  const handleCancel = () => {
    if(!canCancel||cancelLock.current||!scopeCurrent())return;
    showConfirmDialog({
      title: 'Cancel Booking Request?',
      message: 'This withdraws your request from the vendor. It does not confirm a refund.',
      confirmLabel: 'Cancel Request',
      destructive: true,
      onConfirm: async () => {
        if(!scopeCurrent()||cancelLock.current)return;
        cancelLock.current=true;setCancelWorking(true);
        let submitted=false;
        try {
          const fresh=await refetch();
          if(!scopeCurrent())return;
          if(fresh.isError||!isCurrentPendingBooking(fresh.data,bookingId)){
            showToast.warning('Review current booking','The current booking could not be verified as pending. No cancellation was submitted.');
            return;
          }
          submitted=true;
          const response=await cancelMutation.mutateAsync(bookingId);
          if(!scopeCurrent())return;
          const evidence=cancellationEvidence(response,bookingId);
          const [readback]=await refreshBookingStatus();
          if(!scopeCurrent())return;
          if(!evidence||readback.isError||!isCancelledBooking(readback.data,bookingId)){
            setCancelUncertain(true);
            showToast.warning('Cancellation needs review','Cancellation could not be verified. Refresh the current booking; do not submit another request until reviewed.');
            return;
          }
          setRefundEvidence(evidence);
          showToast.info('Booking request cancelled',cancellationMessage(evidence));
        }catch{
          if(!scopeCurrent())return;
          if(submitted){
            setCancelUncertain(true);
            void refreshBookingStatus();
            showToast.warning('Cancellation needs review','The cancellation result is unavailable. Refresh to review the current booking before any further action.');
          }else showToast.warning('Review current booking','Could not verify the current booking. No cancellation was submitted.');
        }finally{
          cancelLock.current=false;
          if(scopeCurrent())setCancelWorking(false);
        }
      },
    });
  };

  const handleCheckout = async () => {
    if(!checkoutReview||checkoutUnconfirmed||checkoutLock.current||!scopeCurrent())return;
    const review=checkoutReview;
    checkoutLock.current=true;setCheckoutPreparing(true);
    let submitted=false;
    try{
      const [fresh,freshStatus]=await refreshBookingStatus();
      if(!scopeCurrent())return;
      if(fresh.isError||freshStatus.isError||!sameHostCheckout(review,reviewHostWithPaymentStatus(fresh.data,bookingId,scope.userId,freshStatus.data??null))){
        setCheckoutOpen(false);
        showToast.warning('Review current booking','The quoted booking or checkout status changed. No checkout was submitted.');
        return;
      }
      const key=await hostCheckoutReceipt(scope,review,{getItem:k=>window.sessionStorage.getItem(k),setItem:(k,v)=>window.sessionStorage.setItem(k,v)});
      if(!scopeCurrent())return;
      if(!key){showToast.warning('Checkout unavailable','Secure checkout receipt unavailable. No checkout was submitted.');return;}
      submitted=true;setCheckoutOpen(false);
      const res=await checkoutMutation.mutateAsync({bookingRequestId:review.bookingId,paymentMode:'PAY_AT_HOST',idempotencyKey:key,scope});
      if(!scopeCurrent())return;
      const resvId=verifiedHostCheckoutAck(res?.data,review);
      const [owned,ownedStatus]=await refreshBookingStatus();
      if(!scopeCurrent())return;
      if(!resvId||owned.isError||ownedStatus.isError||verifiedHostReservationWithStatus(owned.data,bookingId,scope.userId,ownedStatus.data??null)!==resvId){
        setCheckoutUnconfirmed(true);
        showToast.warning('Reservation not confirmed','Review the latest booking status before attempting another checkout. No online payment was launched.');
        return;
      }
      const liveReservation=await localDiscoverApi.getTravelerReservationDetail(resvId);
      if(!scopeCurrent())return;
      if(!verifiesOwnedHostReservation(liveReservation?.data,owned.data,bookingId,scope.userId)){
        setCheckoutUnconfirmed(true);
        showToast.warning('Reservation pass unavailable','The current owned reservation could not be verified. Refresh your booking before opening a pass.');
        return;
      }
      showToast.success('Reservation confirmed · pay at venue','The verified reservation is active. No online funds were captured.');
      router.push(`/reservations/${encodeURIComponent(resvId)}`);
    }catch{
      if(!scopeCurrent())return;
      if(submitted){
        setCheckoutUnconfirmed(true);setCheckoutOpen(false);
        showToast.warning('Reservation not confirmed','Review the current booking before attempting another checkout. No online payment was launched.');
        void refreshBookingStatus();
      }else showToast.warning('Checkout unavailable','Could not review the current booking. No checkout was submitted.');
    }finally{checkoutLock.current=false;if(scopeCurrent())setCheckoutPreparing(false);}
  };

  const openVerifiedVoucher=async()=>{
    if(!reservationId||checkoutLock.current||!scopeCurrent())return;
    checkoutLock.current=true;setCheckoutPreparing(true);
    try{
      const [owned,ownedStatus]=await refreshBookingStatus();
      if(!scopeCurrent()||owned.isError||ownedStatus.isError||verifiedHostReservationWithStatus(owned.data,bookingId,scope.userId,ownedStatus.data??null)!==reservationId)throw Error('Reservation not current');
      const live=await localDiscoverApi.getTravelerReservationDetail(reservationId);
      if(!scopeCurrent())return;
      const legacy=ownedStatus.data?.captureStatus==='pay_at_host_reservation'&&ownedStatus.data.bookingStatus==='accepted';
      if(!verifiesOwnedHostReservation(live?.data,owned.data,bookingId,scope.userId,legacy))throw Error('Reservation not current');
      router.push(`/reservations/${encodeURIComponent(reservationId)}`);
    }catch{if(scopeCurrent())showToast.warning('Reservation pass unavailable','Refresh the current owned booking before opening the pass.');}
    finally{checkoutLock.current=false;if(scopeCurrent())setCheckoutPreparing(false);}
  };

  return (
    <div className="w-full min-w-0 space-y-4" data-testid="booking-detail-receipt">
      {/* Top Action Bar */}
      <Card variant="solid" padding="sm" className="flex flex-wrap items-center justify-between gap-3">
        <Button
          variant="outline"
          size="sm"
          onClick={() => router.back()}
          leftIcon={<AppIcon name="arrow-left" size={16} />}
        >
          Bookings
        </Button>

        <div className="flex flex-wrap items-center gap-2">
          {canCancel ? (
            <Button
              variant="danger"
              size="sm"
              isLoading={cancelWorking||cancelMutation.isPending}
              onClick={handleCancel}
            >
              Cancel Request
            </Button>
          ) : null}
          {canCheckout ? (
            <Button
              variant="primary"
              size="sm"
              isLoading={checkoutPreparing||checkoutMutation.isPending}
              onClick={() => {if(currentReview){setCheckoutReview(currentReview);setCheckoutOpen(true);}}}
              leftIcon={<AppIcon name="credit-card" size={14} />}
            >
              Complete Checkout
            </Button>
          ) : null}
          {reservationId ? (
            <Button
              variant="primary"
              size="sm"
              isLoading={checkoutPreparing}
              onClick={()=>void openVerifiedVoucher()}
              rightIcon={<AppIcon name="arrow-right" size={14} />}
            >
              Open Voucher Pass
            </Button>
          ) : null}
        </div>
      </Card>

      <Card variant="solid" padding="sm" className="space-y-3" aria-label="Booking and payment review">
        {cancelUncertain ? (
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5"
            style={{ borderColor: 'var(--token-semantic-colors-feedback-warning-border)', backgroundColor: 'var(--token-semantic-colors-feedback-warning-background)' }}>
            <p role="status" className="min-w-0 flex-1 text-sm text-primary">Cancellation needs review. Refresh the current booking before any further action; no refund is confirmed.</p>
            <Button variant="outline" size="sm" onClick={()=>void refreshBookingStatus()}>Refresh booking</Button>
          </div>
        ) : null}
        {status==='CANCELLED'||status==='CANCELED' ? (
          <div className="flex items-start gap-2 rounded-xl border px-3 py-2.5"
            style={{ borderColor: 'var(--token-semantic-colors-feedback-warning-border)', backgroundColor: 'var(--token-semantic-colors-feedback-warning-background)' }}>
            <AppIcon name="circle-alert" size={16} color="var(--token-semantic-colors-feedback-warning-text)" className="mt-0.5 shrink-0" />
            <p role="status" className="min-w-0 text-sm text-primary">{cancellationMessage(refundEvidence??'unknown')}</p>
          </div>
        ) : null}
        <section aria-label="Current payment status" className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-xl bg-surface-sunken px-3 py-2.5">
          <div className="min-w-0 flex-1 basis-56 space-y-1 [overflow-wrap:anywhere]">
        {checkingStatus ? (
          <Typography variant="bodySm" color="textSecondary">Checking current payment status…</Typography>
        ) : reservationId ? (
          <>
            <Typography variant="bodySm" weight="semibold">Verified reservation · Pay at venue</Typography>
            <Typography variant="caption" color="textSecondary">No online funds captured by Wakeru.</Typography>
          </>
        ) : currentStatus&&['pay_at_host_confirmed','pay_at_host_reservation'].includes(currentStatus.captureStatus)&&currentStatus.fundsCaptured===false ? (
          <>
            <Typography variant="bodySm" weight="semibold">Pay-at-venue record</Typography>
            <Typography variant="caption" color="textSecondary">No online funds captured by Wakeru. The current reservation is not verified as an active pass; no new checkout.</Typography>
          </>
        ) : needsCheckoutReview ? (
          <>
            <Typography variant="bodySm" weight="semibold">Checkout status needs review</Typography>
            <Typography variant="caption" color="textSecondary">An existing payment or reservation cannot be verified as a new checkout. Do not start a replacement checkout or pay again. Online capture is not verified.</Typography>
          </>
        ) : !currentStatus ? (
          <>
            <Typography variant="bodySm" weight="semibold">Payment status unavailable</Typography>
            <Typography variant="caption" color="textSecondary">The current owned payment status or quote could not be verified. Checkout is disabled.</Typography>
          </>
        ) : currentStatus.captureStatus==='not_started' ? (
          <>
            <Typography variant="bodySm" weight="semibold">No local payment recorded</Typography>
            <Typography variant="caption" color="textSecondary">This does not prove there is no external pending payment intent. Online payment is unavailable. Only explicitly reviewed pay-at-venue checkout may continue if eligible.</Typography>
          </>
        ) : (
          <>
            <Typography variant="bodySm" weight="semibold">Payment record requires review</Typography>
            <Typography variant="caption" color="textSecondary">No online capture or new checkout is verified here.</Typography>
          </>
        )}
          </div>
          <Button size="sm" variant="outline" disabled={checkingStatus||checkoutPreparing} onClick={()=>void refreshBookingStatus()}>Refresh booking status</Button>
        </section>
      </Card>

      {/* Primary Booking Summary Card */}
      <Card
        variant="solid"
        padding="md"
        className="min-w-0 space-y-3"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1 space-y-1.5 [overflow-wrap:anywhere]">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant={
                  status === 'CONFIRMED' || status === 'COMPLETED' || status === 'ACCEPTED'
                    ? 'success'
                    : isNegativeTerminal
                      ? 'danger'
                      : 'warning'
                }
                size="sm"
              >
                {formatStatusLabel(status)}
              </Badge>
              <span
                className="rounded border px-2 py-0.5 font-mono text-xs font-semibold"
                style={{
                  borderColor: 'var(--token-semantic-colors-border-subtle)',
                  backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                  color: 'var(--token-semantic-colors-text-secondary)',
                }}
              >
                #{booking.bookingReference || booking.id}
              </span>
            </div>

            <Typography variant="h2" weight="bold" color="textPrimary">
              {booking.businessName || business?.businessName || 'Booking Request'}
            </Typography>

            <div
              className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs"
              style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
            >
              <span className="inline-flex items-center gap-1.5">
                <AppIcon name="calendar" size={13} />
                {booking.checkInDate || booking.bookingDate
                  ? formatDate(booking.checkInDate || booking.bookingDate)
                  : 'Flexible dates'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <AppIcon name="users" size={13} />
                {guestCount} {guestCount === 1 ? 'guest' : 'guests'}
              </span>
            </div>
          </div>

          {(
            <div
              className="min-w-0 rounded-xl px-3 py-2.5 text-left tabular-nums sm:text-right"
              style={{
                ...NUMERIC_STYLE,
                backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
              }}
            >
              <Typography variant="overline" color="textTertiary">
                QUOTED TOTAL
              </Typography>
              <Typography variant="h2" weight="bold" color="textPrimary">
                {quoteDisplay||'Amount unavailable'}
              </Typography>
            </div>
          )}
        </div>
      </Card>

      <div className={`grid min-w-0 items-start gap-3 ${booking.notes ? 'xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]' : ''}`}>
      {/* Booking Status Timeline */}
      <Card variant="solid" padding="md" className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Typography variant="overline" weight="bold" color="textTertiary">
            BOOKING PROGRESS TIMELINE
          </Typography>
          {isNegativeTerminal ? (
            <Badge variant="danger" size="sm">
              {formatStatusLabel(status)}
            </Badge>
          ) : null}
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {TIMELINE_STEPS.map((step, stepIdx) => {
            const reached = !isNegativeTerminal && activeStepIndex >= stepIdx;
            const isCurrent = !isNegativeTerminal && activeStepIndex === stepIdx;
            return (
              <div
                key={step}
                className="flex min-w-0 items-center justify-center gap-1.5 px-2 py-2 text-center transition-colors"
                style={{
                  borderRadius: 'var(--token-semantic-radii-control)',
                  backgroundColor: isCurrent
                    ? 'var(--token-semantic-colors-interaction-primary-soft)'
                    : reached
                      ? 'var(--token-semantic-colors-feedback-success-background)'
                      : 'var(--token-semantic-colors-surface-sunken)',
                }}
              >
                {reached ? (
                  <AppIcon
                    name="check"
                    size={13}
                    color={
                      isCurrent
                        ? 'var(--token-semantic-colors-interaction-primary-default)'
                        : 'var(--token-semantic-colors-feedback-success-text)'
                    }
                  />
                ) : null}
                <Typography
                  variant="caption"
                  weight={reached ? 'bold' : 'medium'}
                  color={reached ? 'textPrimary' : 'textSecondary'}
                >
                  {formatStatusLabel(step)}
                </Typography>
              </div>
            );
          })}
        </div>

        {isNegativeTerminal && formatBookingReason(cancellationReason) ? (
          <div
            className="rounded-xl border px-3 py-2 text-sm [overflow-wrap:anywhere]"
            style={{
              borderColor: 'var(--token-semantic-colors-feedback-error-border)',
              backgroundColor: 'var(--token-semantic-colors-feedback-error-background)',
              color: 'var(--token-semantic-colors-feedback-error-text)',
            }}
          >
            <strong>Reason:</strong> {formatBookingReason(cancellationReason)}
          </div>
        ) : null}

        {statusHistory.length > 0 ? (
          <ol
            className="space-y-2 border-t pt-3"
            style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
          >
            {statusHistory.map((h, i) => (
              <li key={`${h.status}-${h.timestamp}-${i}`} className="flex min-w-0 items-start gap-2 text-xs text-secondary">
                <span aria-hidden="true" className="mt-1.5 size-2 shrink-0 rounded-full bg-surface-sunken border border-default" />
                <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  <strong style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                    {formatStatusLabel(h.status)}
                  </strong>{' '}
                  · {h.actor}
                  {formatBookingReason(h.reason) ? ` — ${formatBookingReason(h.reason)}` : ''}
                </div>
                {h.timestamp ? (
                  <span
                    className="tabular-nums"
                    style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                  >
                    {formatDate(h.timestamp)}
                  </span>
                ) : null}
              </li>
            ))}
          </ol>
        ) : null}
      </Card>

      {booking.notes ? (
        <Card variant="solid" padding="md" className="min-w-0 space-y-1.5">
          <Typography variant="overline" weight="bold" color="textTertiary">
            NOTES
          </Typography>
          <Typography variant="bodySm" color="textPrimary" className="whitespace-pre-wrap [overflow-wrap:anywhere]">
            {booking.notes}
          </Typography>
        </Card>
      ) : null}
      </div>

      {business &&
      typeof business.latitude === 'number' &&
      typeof business.longitude === 'number' ? (
        <VenueLocationMapCard
          venueName={business.businessName}
          address={business.address}
          city={business.city}
          country={business.country}
          latitude={business.latitude}
          longitude={business.longitude}
          isConfirmedBooking={status === 'CONFIRMED' || status === 'COMPLETED'}
          bookingRef={booking.bookingReference}
        />
      ) : null}

      <Modal
        isOpen={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        title="Confirm Reservation Checkout"
        description="Reserve without online payment only after reviewing the current booking and quoted total."
        size="md"
      >
        <div className="space-y-2.5">
          <div className="rounded-xl border p-3 text-sm" role="status">
            <strong>Online payment unavailable</strong>
            <p>Wakeru cannot verify online capture or provider readiness here. Do not start another payment attempt.</p>
          </div>
          <Typography variant="bodySm" weight="semibold">Quoted total: {checkoutReview?formatBookingQuote({priceSnapshotMinor:checkoutReview.amountMinor,currency:checkoutReview.currency}):'Unavailable'}</Typography>
          {checkoutReview&&!isFetching&&!sameHostCheckout(checkoutReview,currentReview)?<p role="alert" className="text-sm">The current booking changed. Close and review the latest quote before continuing.</p>:null}

          <button
            type="button"
            disabled={checkoutMutation.isPending||checkoutPreparing||checkoutUnconfirmed||!checkoutReview||!currentReview||!sameHostCheckout(checkoutReview,currentReview)}
            onClick={()=>void handleCheckout()}
            className="flex w-full cursor-pointer items-center justify-between gap-3 border p-3.5 text-left transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-60"
            style={{
              borderRadius: 'var(--token-semantic-radii-control)',
              borderColor: 'var(--token-semantic-colors-border-default)',
              backgroundColor: 'var(--token-semantic-colors-surface-raised)',
            }}
          >
            <div className="flex min-w-0 items-start gap-3">
              <span
                className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center border"
                style={{
                  borderRadius: 'var(--token-semantic-radii-control)',
                  borderColor: 'var(--token-semantic-colors-border-subtle)',
                  backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                  color: 'var(--token-semantic-colors-text-secondary)',
                }}
              >
                <AppIcon name="store" size={16} />
              </span>
              <div className="min-w-0">
                <Typography variant="bodySm" weight="bold" color="textPrimary">
                  Reserve Now · Pay at Venue
                </Typography>
                <Typography variant="caption" color="textSecondary" className="block">
                  Confirm your reviewed reservation and pay directly at the venue. No online payment is taken.
                </Typography>
              </div>
            </div>
            <AppIcon
              name="arrow-right"
              size={16}
              className="shrink-0"
              color="var(--token-semantic-colors-text-tertiary)"
            />
          </button>
        </div>
      </Modal>
    </div>
  );
}



// 'use client';

// import React, { useEffect, useRef, useState } from 'react';
// import { useRouter } from 'next/navigation';
// import {
//   useBusinessDetail,
//   useCancelBookingRequest,
//   useCheckoutBooking,
//   useTravelerBookingDetail,
// } from '@/hooks/useLocal';
// import { formatCurrency, formatDate } from '@/lib/formatters';
// import { showConfirmDialog } from '@/stores/dialog.store';
// import { showToast } from '@/stores/toast.store';
// import { AppIcon } from '@/design-system/components/AppIcon';
// import { Badge } from '@/design-system/components/Badge';
// import { Button } from '@/design-system/components/Button';
// import { Card } from '@/design-system/components/Card';
// import { EmptyState, RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
// import { GlassCard } from '@/design-system/components/GlassCard';
// import { Modal } from '@/design-system/components/Modal';
// import { Typography } from '@/design-system/components/Typography';
// import { VenueLocationMapCard } from '@/design-system/components/VenueLocationMapCard';

// export function BookingDetailClient({ bookingId }: { bookingId: string }) {
//   const router = useRouter();
//   const [checkoutOpen, setCheckoutOpen] = useState(false);

//   const {
//     data: booking,
//     isLoading,
//     isError,
//     refetch,
//   } = useTravelerBookingDetail(bookingId);

//   const { data: business } = useBusinessDetail(booking?.businessId);
//   const cancelMutation = useCancelBookingRequest();
//   const checkoutMutation = useCheckoutBooking();

//   const hasCached = Boolean(booking);

//   if (isLoading && !hasCached) {
//     return (
//       <div className="mx-auto max-w-4xl space-y-4">
//         <Skeleton height={48} />
//         <Skeleton height={180} />
//         <Skeleton height={220} />
//       </div>
//     );
//   }

//   if (isError && !booking) {
//     return (
//       <RetryErrorState
//         title="Unable to Load Booking"
//         message="Could not fetch this booking detail."
//         onRetry={() => void refetch()}
//       />
//     );
//   }

//   if (!booking) {
//     return (
//       <Card variant="outlined" padding="lg">
//         <EmptyState
//           icon="calendar"
//           title="Booking Not Found"
//           description="We could not locate this booking request."
//           actionLabel="All Bookings"
//           onAction={() => router.push('/bookings')}
//         />
//       </Card>
//     );
//   }

//   const status = String(booking.status || 'REQUESTED').toUpperCase();
//   const amountMajor = (booking.priceSnapshotMinor ?? 0) / 100;
//   const currency = booking.currency || 'INR';
//   const canCancel = status === 'REQUESTED' || status === 'PENDING';
//   const canCheckout = status === 'ACCEPTED';
//   const reservationId = (booking as { reservationId?: string }).reservationId;
//   const statusHistory = booking.statusHistory || [];
//   const TIMELINE_STEPS = ['REQUESTED', 'ACCEPTED', 'CONFIRMED', 'COMPLETED'];

//   const handleCancel = () => {
//     showConfirmDialog({
//       title: 'Cancel Booking Request?',
//       message: 'This action withdraws your request from the vendor.',
//       confirmLabel: 'Cancel Request',
//       destructive: true,
//       onConfirm: () => {
//         cancelMutation.mutate(booking.id, {
//           onSuccess: () => {
//             showToast.info('Cancelled', 'Booking request cancelled.');
//             void refetch();
//           },
//         });
//       },
//     });
//   };

//   const handleCheckout = (paymentMode: 'ONLINE_ESCROW' | 'PAY_AT_HOST') => {
//     checkoutMutation.mutate(
//       { bookingRequestId: booking.id, paymentMode },
//       {
//         onSuccess: (res) => {
//           const payload = (res as {
//             data?: {
//               requiresGatewayCheckout?: boolean;
//               checkoutUrl?: string;
//               gatewayUrl?: string;
//               reservation?: { id?: string };
//             };
//             requiresGatewayCheckout?: boolean;
//             checkoutUrl?: string;
//             gatewayUrl?: string;
//             reservation?: { id?: string };
//           } | undefined);

//           const gatewayFlag =
//             payload?.data?.requiresGatewayCheckout ?? payload?.requiresGatewayCheckout;
//           const gatewayRedirect =
//             payload?.data?.checkoutUrl ??
//             payload?.data?.gatewayUrl ??
//             payload?.checkoutUrl ??
//             payload?.gatewayUrl;

//           setCheckoutOpen(false);

//           if (gatewayFlag && gatewayRedirect && typeof window !== 'undefined') {
//             showToast.info('Redirecting to Gateway', 'Complete online payment in the gateway window.');
//             window.open(gatewayRedirect, '_blank', 'noopener,noreferrer');
//             void refetch();
//             return;
//           }

//           showToast.success('Booking Confirmed', 'Your reservation pass is active.');
//           void refetch();
//           const resvId = payload?.reservation?.id || payload?.data?.reservation?.id;
//           if (resvId) {
//             router.push(`/reservations/${resvId}`);
//           }
//         },
//         onError: (err: unknown) => {
//           showToast.error(
//             'Checkout Failed',
//             err instanceof Error ? err.message : 'Unable to complete booking checkout.',
//           );
//         },
//       },
//     );
//   };

//   return (
//     <div className="mx-auto max-w-4xl space-y-6">
//       <div className="flex flex-wrap items-center justify-between gap-3">
//         <Button
//           variant="glass"
//           size="sm"
//           onClick={() => router.back()}
//           leftIcon={<AppIcon name="arrow-left" size={18} />}
//           style={{ borderRadius: 'var(--token-semantic-radii-pill)' }}
//         >
//           Bookings
//         </Button>

//         <div className="flex flex-wrap gap-2">
//           {canCancel && (
//             <Button variant="danger" size="sm" onClick={handleCancel}>
//               Cancel Request
//             </Button>
//           )}
//           {canCheckout && (
//             <Button variant="primary" size="sm" onClick={() => setCheckoutOpen(true)}>
//               Complete Checkout
//             </Button>
//           )}
//           {reservationId && (
//             <Button
//               variant="primary"
//               size="sm"
//               onClick={() => router.push(`/reservations/${reservationId}`)}
//             >
//               Open Voucher Pass
//             </Button>
//           )}
//         </div>
//       </div>

//       <GlassCard variant="prominent" padding="lg">
//         <div className="flex flex-wrap items-start justify-between gap-4">
//           <div className="space-y-1.5">
//             <Badge
//               variant={
//                 status === 'CONFIRMED' || status === 'COMPLETED' || status === 'ACCEPTED'
//                   ? 'success'
//                   : status === 'CANCELLED' || status === 'DECLINED'
//                     ? 'danger'
//                     : 'warning'
//               }
//               size="sm"
//             >
//               {status}
//             </Badge>
//             <Typography variant="h1" weight="bold" color="textPrimary">
//               {booking.businessName || business?.businessName || 'Booking Request'}
//             </Typography>
//             <Typography variant="caption" color="textSecondary">
//               Ref #{booking.bookingReference || booking.id} ·{' '}
//               {booking.checkInDate || booking.bookingDate
//                 ? formatDate(booking.checkInDate || booking.bookingDate)
//                 : 'Flexible'}{' '}
//               · {booking.guestCount ?? 1} guests
//             </Typography>
//           </div>

//           {amountMajor > 0 && (
//             <div className="text-right tabular-nums">
//               <Typography variant="caption" color="textSecondary">
//                 QUOTED TOTAL
//               </Typography>
//               <Typography variant="h1" weight="bold" color="textPrimary">
//                 {formatCurrency(amountMajor, currency)}
//               </Typography>
//             </div>
//           )}
//         </div>
//       </GlassCard>

//       {/* Booking Status Timeline */}
//       <Card variant="outlined" padding="md" className="space-y-3">
//         <Typography variant="caption" weight="semibold" color="textSecondary">
//           BOOKING PROGRESS TIMELINE
//         </Typography>
//         <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
//           {TIMELINE_STEPS.map((step) => {
//             const reached =
//               status === step ||
//               TIMELINE_STEPS.indexOf(status) >= TIMELINE_STEPS.indexOf(step);
//             return (
//               <div
//                 key={step}
//                 className="rounded-xl border px-3 py-2 text-center"
//                 style={{
//                   borderColor: reached
//                     ? 'var(--token-semantic-colors-accent)'
//                     : 'var(--token-semantic-colors-border-light)',
//                   backgroundColor: reached
//                     ? 'var(--token-semantic-colors-surface-muted)'
//                     : 'var(--token-semantic-colors-surface)',
//                 }}
//               >
//                 <Typography
//                   variant="caption"
//                   weight={reached ? 'bold' : 'normal'}
//                   color={reached ? 'textPrimary' : 'textSecondary'}
//                 >
//                   {step}
//                 </Typography>
//               </div>
//             );
//           })}
//         </div>
//         {statusHistory.length > 0 && (
//           <div className="space-y-1 border-t pt-2" style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}>
//             {statusHistory.map((h, i) => (
//               <Typography key={i} variant="caption" color="textSecondary" className="block">
//                 {h.status} · {h.actor}
//                 {h.timestamp ? ` (${formatDate(h.timestamp)})` : ''}
//                 {h.reason ? ` — ${h.reason}` : ''}
//               </Typography>
//             ))}
//           </div>
//         )}
//       </Card>

//       {booking.notes && (
//         <Card variant="outlined" padding="md">
//           <Typography variant="caption" weight="semibold" color="textSecondary">
//             NOTES
//           </Typography>
//           <Typography variant="body" color="textPrimary" className="mt-1">
//             {booking.notes}
//           </Typography>
//         </Card>
//       )}

//       {business &&
//         typeof business.latitude === 'number' &&
//         typeof business.longitude === 'number' && (
//           <VenueLocationMapCard
//             venueName={business.businessName}
//             address={business.address}
//             city={business.city}
//             country={business.country}
//             latitude={business.latitude}
//             longitude={business.longitude}
//             isConfirmedBooking={status === 'CONFIRMED' || status === 'COMPLETED'}
//             bookingRef={booking.bookingReference}
//           />
//         )}

//       <Modal
//         isOpen={checkoutOpen}
//         onClose={() => setCheckoutOpen(false)}
//         title="Confirm Reservation Checkout"
//         description="Choose how to settle this accepted booking."
//       >
//         <div className="space-y-3">
//           <Button
//             variant="primary"
//             className="w-full"
//             isLoading={checkoutMutation.isPending}
//             onClick={() => handleCheckout('ONLINE_ESCROW')}
//           >
//             Pay Online (Protected Escrow)
//           </Button>
//           <Button
//             variant="outline"
//             className="w-full"
//             isLoading={checkoutMutation.isPending}
//             onClick={() => handleCheckout('PAY_AT_HOST')}
//           >
//             Reserve Now · Pay at Venue
//           </Button>
//         </div>
//       </Modal>
//     </div>
//   );
// }
