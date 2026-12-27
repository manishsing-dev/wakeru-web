'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  useBusinessDetail,
  useTravelerReservationDetail,
} from '@/hooks/useLocal';
import { useMyTrips } from '@/hooks/useTrips';
import { formatDate } from '@/lib/formatters';
import { formatBookingQuote } from '@/lib/bookingCheckoutReview';
import { useAuth } from '@/features/auth/AuthContext';
import { useRegionStore } from '@/stores/region.store';
import { getActiveQueryScope, type QueryScope } from '@/lib/queryScope';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { EmptyState, RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
import { GlassCard } from '@/design-system/components/GlassCard';
import { Modal } from '@/design-system/components/Modal';
import { Typography } from '@/design-system/components/Typography';
import { VenueLocationMapCard } from '@/design-system/components/VenueLocationMapCard';

export default function ReservationDetailPage() {
  const params=useParams();
  const reservationId=typeof params?.id==='string'?params.id:'';
  const {user}=useAuth();
  const region=useRegionStore(state=>state.regionCode);
  const scope=getActiveQueryScope();
  if(!user?._id||scope.userId!==user._id||scope.region!==region)return <Skeleton height={240}/>;
  return <ScopedReservationDetail key={JSON.stringify([scope.userId,scope.region,reservationId])} reservationId={reservationId} scope={scope}/>;
}
function ScopedReservationDetail({reservationId,scope}:{reservationId:string;scope:QueryScope}){
  const router=useRouter();
  const mounted=useRef(false);
  useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false;};},[]);
  const scopeCurrent=()=>{const active=getActiveQueryScope();return mounted.current&&active.userId===scope.userId&&active.region===scope.region;};

  const [tripModalOpen, setTripModalOpen] = useState(false);
  const [pinModalOpen, setPinModalOpen] = useState(false);

  const {
    data: reservation,
    isLoading,
    isFetching,
    isError,
    refetch,
  } = useTravelerReservationDetail(reservationId);
  const { data: business } = useBusinessDetail(isError||isFetching?undefined:reservation?.businessId);
  const { data: tripsPages } = useMyTrips();

  const trips = useMemo(
    () => tripsPages?.pages.flatMap((p) => p?.trips || []) ?? [],
    [tripsPages],
  );

  if (isLoading || isFetching) {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <Skeleton height={48} />
        <Skeleton height={200} />
        <Skeleton height={240} />
      </div>
    );
  }

  if (isError) {
    return (
      <RetryErrorState
        title="Unable to Load Reservation"
        message="The current owned reservation could not be verified. Connect and refresh; an old cached pass cannot authorize access."
        onRetry={() => void refetch()}
      />
    );
  }

  if (!reservation) {
    return (
      <Card variant="outlined" padding="lg">
        <EmptyState
          icon="file-text"
          title="Reservation Not Found"
          description="Could not locate this confirmed reservation pass."
          actionLabel="All Bookings"
          onAction={() => router.push('/bookings')}
        />
      </Card>
    );
  }

  const quotedTotal=formatBookingQuote(reservation);
  const knownConfirmed=reservation.status==='CONFIRMED';
  const inferredCategory = (() => {
    const raw = String(business?.category || '').toLowerCase();
    if (raw.includes('restaurant') || raw.includes('cafe') || raw.includes('dining')) return 'food';
    if (raw.includes('cab') || raw.includes('rental') || raw.includes('transport')) return 'transport';
    if (raw.includes('tour') || raw.includes('activity')) return 'activity';
    return 'stay';
  })();

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => router.back()}
          leftIcon={<AppIcon name="arrow-left" size={18} />}
        >
          Back
        </Button>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={()=>void refetch()}>Refresh reservation status</Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setPinModalOpen(true)}
            leftIcon={<AppIcon name="map-pin" size={16} />}
          >
            Pin to Trip Itinerary
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => setTripModalOpen(true)}
            leftIcon={<AppIcon name="plus" size={16} />}
          >
            Split with Group
          </Button>
        </div>
      </div>

      {/* Voucher Hero */}
      <GlassCard variant="prominent" padding="lg">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <Badge variant={knownConfirmed?'success':reservation.status==='CANCELLED'?'danger':'neutral'} size="sm">
              {reservation.status==='UNKNOWN'?'Reservation status unavailable':reservation.status}
            </Badge>
            <Typography variant="h1" weight="bold" color="textPrimary">
              {reservation.businessName || business?.businessName || 'Reservation'}
            </Typography>
            <Typography variant="caption" color="textSecondary">
              Booking reference (not an access code): {reservation.bookingReference || 'Unavailable'}
            </Typography>
          </div>

          {(
            <div className="text-right tabular-nums">
              <Typography variant="caption" color="textSecondary">
                RESERVATION QUOTE
              </Typography>
              <Typography variant="h1" weight="bold" color="textPrimary">
                {quotedTotal||'Amount unavailable'}
              </Typography>
            </div>
          )}
        </div>
      </GlassCard>

      {/* Current backend has no issued credential provenance. Never display a
          derived/fallback code or raw old PIN, OTP, QR, WiFi or access fields. */}
      <Card variant="outlined" padding="md" className="space-y-2">
        <Typography variant="body" weight="bold" color="textPrimary">Check-in credentials unavailable</Typography>
        <Typography variant="caption" color="textSecondary">A verified issued access credential is not available here. Confirm check-in instructions with the venue. Your booking reference is not an access code.</Typography>
      </Card>

      <Card variant="outlined" padding="md">
        <div className="divide-y text-sm" style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}>
          {(reservation.startAt || reservation.bookingDate) && (
            <div className="flex justify-between py-2.5">
              <span className="text-text-secondary">Start / Date</span>
              <span className="font-semibold text-text-primary">
                {formatDate(reservation.startAt || reservation.bookingDate || '')}
              </span>
            </div>
          )}
          {reservation.endAt && (
            <div className="flex justify-between py-2.5">
              <span className="text-text-secondary">End Date</span>
              <span className="font-semibold text-text-primary">
                {formatDate(reservation.endAt)}
              </span>
            </div>
          )}
          {(reservation.serviceName) && (
            <div className="flex justify-between py-2.5">
              <span className="text-text-secondary">Service</span>
              <span className="font-semibold text-text-primary">
                {reservation.serviceName}
              </span>
            </div>
          )}
        </div>
      </Card>

      {business &&
        typeof business.latitude === 'number' &&
        typeof business.longitude === 'number' && Number.isFinite(business.latitude) && Number.isFinite(business.longitude) && Math.abs(business.latitude)<=90 && Math.abs(business.longitude)<=180 && (business.latitude!==0||business.longitude!==0) && (
          <VenueLocationMapCard
            venueName={business.businessName}
            address={business.address}
            city={business.city}
            country={business.country}
            latitude={business.latitude}
            longitude={business.longitude}
            googleMapsUrl={business.googleMapsUrl}
            isConfirmedBooking={knownConfirmed}
            bookingRef={reservation.bookingReference}
          />
        )}

      <Modal
        isOpen={tripModalOpen}
        onClose={() => setTripModalOpen(false)}
        title="Split Reservation with Trip"
        description="Open an expense draft with the reservation title only. Enter what you actually paid in the selected destination currency; a quote is not proof of payment."
      >
        <div className="space-y-2">
          {trips.length === 0 ? (
            <Button variant="primary" onClick={() => router.push('/trips/create')}>
              Create a Trip First
            </Button>
          ) : (
            trips.map((trip) => (
              <button
                key={trip._id}
                type="button"
                onClick={() => {
                  const title =
                    reservation.businessName || business?.businessName || 'Booked Stay';
                  if(!scopeCurrent())return;
                  router.push(
                    `/trips/${encodeURIComponent(trip._id)}/expenses/add?title=${encodeURIComponent(title)}&category=${inferredCategory}`,
                  );
                }}
                className="flex w-full items-center justify-between rounded-xl border p-3 text-left"
                style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
              >
                <Typography variant="body" weight="semibold" color="textPrimary">
                  {trip.title}
                </Typography>
                <AppIcon name="chevron-right" size={16} />
              </button>
            ))
          )}
        </div>
      </Modal>

      <Modal
        isOpen={pinModalOpen}
        onClose={() => setPinModalOpen(false)}
        title="Pin Reservation to Trip Itinerary"
        description="Choose a trip to add this venue as an itinerary stop."
      >
        <div className="space-y-2">
          {trips.length === 0 ? (
            <Button variant="primary" onClick={() => router.push('/trips/create')}>
              Create a Trip First
            </Button>
          ) : (
            trips.map((trip) => (
              <button
                key={trip._id}
                type="button"
                onClick={() => {
                  const stopTitle =
                    reservation.businessName || business?.businessName || 'Booked Stop';
                  if(!scopeCurrent())return;
                  router.push(
                    `/trips/${encodeURIComponent(trip._id)}/stops/add?name=${encodeURIComponent(stopTitle)}`,
                  );
                }}
                className="flex w-full items-center justify-between rounded-xl border p-3 text-left"
                style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
              >
                <Typography variant="body" weight="semibold" color="textPrimary">
                  {trip.title}
                </Typography>
                <AppIcon name="chevron-right" size={16} />
              </button>
            ))
          )}
        </div>
      </Modal>
    </div>
  );
}
