'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  useBusinessDetail,
  useCancelBookingRequest,
  useCheckoutBooking,
  useTravelerBookingDetail,
} from '@/hooks/useLocal';
import { formatCurrency, formatDate } from '@/lib/formatters';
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
  const router = useRouter();
  const [checkoutOpen, setCheckoutOpen] = useState(false);

  const {
    data: booking,
    isLoading,
    isError,
    refetch,
  } = useTravelerBookingDetail(bookingId);

  const { data: business } = useBusinessDetail(booking?.businessId);
  const cancelMutation = useCancelBookingRequest();
  const checkoutMutation = useCheckoutBooking();

  const hasCached = Boolean(booking);

  if (isLoading && !hasCached) {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <Skeleton height={44} />
        <Skeleton height={156} />
        <Skeleton height={200} />
      </div>
    );
  }

  if (isError && !booking) {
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

  const status = String(booking.status || 'REQUESTED').toUpperCase();
  const isNegativeTerminal = TERMINAL_NEGATIVE_STATUSES.has(status);
  const normalizedStepStatus = status === 'PENDING' ? 'REQUESTED' : status;
  const activeStepIndex = TIMELINE_STEPS.indexOf(
    normalizedStepStatus as (typeof TIMELINE_STEPS)[number],
  );

  const amountMajor = (booking.priceSnapshotMinor ?? 0) / 100;
  const currency = booking.currency || 'INR';
  const canCancel = status === 'REQUESTED' || status === 'PENDING';
  const canCheckout = status === 'ACCEPTED';
  const reservationId =
    (booking as { reservation?: { id?: string }; reservationId?: string }).reservation?.id ||
    (booking as { reservationId?: string }).reservationId;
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
    showConfirmDialog({
      title: 'Cancel Booking Request?',
      message: 'This action withdraws your request from the vendor.',
      confirmLabel: 'Cancel Request',
      destructive: true,
      onConfirm: () => {
        cancelMutation.mutate(booking.id, {
          onSuccess: () => {
            showToast.info('Cancelled', 'Booking request cancelled.');
            void refetch();
          },
          onError: (err: unknown) => {
            showToast.fromError(err, 'Could not cancel booking request');
          },
        });
      },
    });
  };

  const handleCheckout = (paymentMode: 'ONLINE_ESCROW' | 'PAY_AT_HOST') => {
    checkoutMutation.mutate(
      { bookingRequestId: booking.id, paymentMode },
      {
        onSuccess: (res) => {
          const payload = res as
            | {
                data?: {
                  requiresGatewayCheckout?: boolean;
                  checkoutUrl?: string;
                  gatewayUrl?: string;
                  reservation?: { id?: string };
                };
                requiresGatewayCheckout?: boolean;
                checkoutUrl?: string;
                gatewayUrl?: string;
                reservation?: { id?: string };
              }
            | undefined;

          const gatewayFlag =
            payload?.data?.requiresGatewayCheckout ?? payload?.requiresGatewayCheckout;
          const gatewayRedirect =
            payload?.data?.checkoutUrl ??
            payload?.data?.gatewayUrl ??
            payload?.checkoutUrl ??
            payload?.gatewayUrl;

          setCheckoutOpen(false);

          if (gatewayFlag && gatewayRedirect && typeof window !== 'undefined') {
            showToast.info(
              'Redirecting to Gateway',
              'Complete online payment in the gateway window.',
            );
            window.open(gatewayRedirect, '_blank', 'noopener,noreferrer');
            void refetch();
            return;
          }

          showToast.success('Booking Confirmed', 'Your reservation pass is active.');
          void refetch();
          const resvId = payload?.reservation?.id || payload?.data?.reservation?.id;
          if (resvId) {
            router.push(`/reservations/${resvId}`);
          }
        },
        onError: (err: unknown) => {
          showToast.error(
            'Checkout Failed',
            err instanceof Error ? err.message : 'Unable to complete booking checkout.',
          );
        },
      },
    );
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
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
              isLoading={cancelMutation.isPending}
              onClick={handleCancel}
            >
              Cancel Request
            </Button>
          ) : null}
          {canCheckout ? (
            <Button
              variant="primary"
              size="sm"
              onClick={() => setCheckoutOpen(true)}
              leftIcon={<AppIcon name="credit-card" size={14} />}
            >
              Complete Checkout
            </Button>
          ) : null}
          {reservationId ? (
            <Button
              variant="primary"
              size="sm"
              onClick={() => router.push(`/reservations/${reservationId}`)}
              rightIcon={<AppIcon name="arrow-right" size={14} />}
            >
              Open Voucher Pass
            </Button>
          ) : null}
        </div>
      </div>

      {/* Primary Booking Summary Card */}
      <Card
        variant="outlined"
        padding="lg"
        pattern="hero"
        patternDensity="minimal"
        className="space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-1.5">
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

          {amountMajor > 0 ? (
            <div
              className="shrink-0 border px-4 py-2.5 text-right tabular-nums"
              style={{
                ...NUMERIC_STYLE,
                borderRadius: 'var(--token-semantic-radii-control)',
                borderColor: 'var(--token-semantic-colors-border-subtle)',
                backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
              }}
            >
              <Typography variant="overline" color="textTertiary">
                QUOTED TOTAL
              </Typography>
              <Typography variant="h2" weight="bold" color="textPrimary">
                {formatCurrency(amountMajor, currency)}
              </Typography>
            </div>
          ) : null}
        </div>
      </Card>

      {/* Booking Status Timeline */}
      <Card variant="outlined" padding="md" className="space-y-3.5">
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
                className="flex items-center justify-center gap-1.5 border px-3 py-2.5 text-center transition-colors"
                style={{
                  borderRadius: 'var(--token-semantic-radii-control)',
                  borderColor: isCurrent
                    ? 'var(--token-semantic-colors-interaction-primary-default)'
                    : reached
                      ? 'var(--token-semantic-colors-feedback-success-border)'
                      : 'var(--token-semantic-colors-border-subtle)',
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

        {isNegativeTerminal && cancellationReason ? (
          <div
            className="rounded-xl border px-3 py-2 text-xs"
            style={{
              borderColor: 'var(--token-semantic-colors-feedback-error-border)',
              backgroundColor: 'var(--token-semantic-colors-feedback-error-background)',
              color: 'var(--token-semantic-colors-feedback-error-text)',
            }}
          >
            <strong>Reason:</strong> {cancellationReason}
          </div>
        ) : null}

        {statusHistory.length > 0 ? (
          <div
            className="space-y-1.5 border-t pt-3"
            style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
          >
            {statusHistory.map((h, i) => (
              <div
                key={`${h.status}-${h.timestamp}-${i}`}
                className="flex flex-wrap items-center justify-between gap-2 text-xs"
                style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
              >
                <span>
                  <strong style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                    {formatStatusLabel(h.status)}
                  </strong>{' '}
                  · {h.actor}
                  {h.reason ? ` — ${h.reason}` : ''}
                </span>
                {h.timestamp ? (
                  <span
                    className="tabular-nums"
                    style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                  >
                    {formatDate(h.timestamp)}
                  </span>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}
      </Card>

      {booking.notes ? (
        <Card variant="outlined" padding="md" className="space-y-1.5">
          <Typography variant="overline" weight="bold" color="textTertiary">
            NOTES
          </Typography>
          <Typography variant="bodySm" color="textPrimary">
            {booking.notes}
          </Typography>
        </Card>
      ) : null}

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
        description="Choose how you would like to settle this accepted booking."
        size="md"
      >
        <div className="space-y-2.5">
          <button
            type="button"
            disabled={checkoutMutation.isPending}
            onClick={() => handleCheckout('ONLINE_ESCROW')}
            className="flex w-full cursor-pointer items-center justify-between gap-3 border p-3.5 text-left transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-60"
            style={{
              borderRadius: 'var(--token-semantic-radii-control)',
              borderColor: 'var(--token-semantic-colors-interaction-primary-default)',
              backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
            }}
          >
            <div className="flex min-w-0 items-start gap-3">
              <span
                className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center"
                style={{
                  borderRadius: 'var(--token-semantic-radii-control)',
                  backgroundColor: 'var(--token-semantic-colors-interaction-primary-default)',
                  color: 'var(--token-semantic-colors-interaction-on-primary)',
                }}
              >
                <AppIcon name="shield-check" size={16} />
              </span>
              <div className="min-w-0">
                <Typography variant="bodySm" weight="bold" color="textPrimary">
                  Pay Online (Protected Escrow)
                </Typography>
                <Typography variant="caption" color="textSecondary" className="block">
                  Instant voucher confirmation with protected payment holding.
                </Typography>
              </div>
            </div>
            <AppIcon
              name="arrow-right"
              size={16}
              className="shrink-0"
              color="var(--token-semantic-colors-interaction-primary-default)"
            />
          </button>

          <button
            type="button"
            disabled={checkoutMutation.isPending}
            onClick={() => handleCheckout('PAY_AT_HOST')}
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
                  Lock in your reservation and pay directly at check-in or arrival.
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

// import React, { useState } from 'react';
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
