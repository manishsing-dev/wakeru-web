'use client';

import React, { useEffect, useId, useMemo, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/features/auth/AuthContext';
import {
  useBusinessDetail,
  useBusinessOffers,
  useBusinessReviews,
  useBusinessServices,
  useCreateBookingRequest,
  useCreateReview,
  useCreateServiceHold,
  usePublicBusinessServices,
  usePublicBusinessServicesByType,
  useRecordInteraction,
  useReleaseServiceHold,
  useReportBusiness,
  useReportReview,
  useReviewsSummary,
  useServiceAvailability,
  useServiceBlueprint,
  useServiceTimeSlots,
  useStartTravelerConversation,
} from '@/hooks/useLocal';
import { useMyTrips } from '@/hooks/useTrips';
import { bookingQuoteExponent } from '@/lib/bookingCheckoutReview';
import { getActiveQueryScope, getActiveQueryScopeRevision } from '@/lib/queryScope';
import { useRegionStore } from '@/stores/region.store';
import { validMarketplaceAvailabilityRequest } from '@/lib/marketplaceAvailabilityProof';
import { formatCurrency, formatDate } from '@/lib/formatters';
import { showToast } from '@/stores/toast.store';
import type { BusinessService, InventoryHold } from '@/types/local.types';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { EmptyState, RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
import { Input } from '@/design-system/components/Input';
import { Modal } from '@/design-system/components/Modal';
import { Typography } from '@/design-system/components/Typography';
import { VenueLocationMapCard } from '@/design-system/components/VenueLocationMapCard';

const TOKEN_SELECT_STYLE: React.CSSProperties = {
  minHeight: 'var(--token-semantic-sizes-touch-target-min)',
  borderRadius: 'var(--token-semantic-radii-control)',
  borderColor: 'var(--token-component-colors-input-border)',
  backgroundColor: 'var(--token-component-colors-input-background)',
  color: 'var(--token-component-colors-input-text)',
  fontSize: 'var(--token-semantic-typography-body-size)',
  outlineColor: 'var(--token-component-colors-input-focus)',
};

const TEXTAREA_STYLE: React.CSSProperties = {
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

function verifiedServiceRate(service:BusinessService,businessId:string) {
  if(service.businessId!==businessId||!service.id||service.status!=='published'||service.isAvailable!==true)return null;
  const minor=service.basePriceMinor??service.priceMinor;
  if(typeof minor!=='number'||!Number.isSafeInteger(minor)||minor<0)return null;
  if(minor===0)return {quote:true as const};
  const exponent=bookingQuoteExponent(service.currency);
  if(exponent===null||typeof service.currency!=='string')return null;
  return {quote:false as const,amountMajor:minor/(10**exponent),currency:service.currency};
}
// Only invoked by explicit booking/hold actions, never for render state.
function freshInventoryTimestamp(checkedAt:number):boolean {
  const now=Date.now();
  return Number.isFinite(checkedAt)&&now-checkedAt<=30_000&&checkedAt-now<=5000;
}
function unexpiredHold(expiresAt:string):boolean {
  return Date.parse(expiresAt)>Date.now();
}
function formatEnumLabel(value?: unknown): string {
  const raw = String(value || '').trim();
  if (!raw) return '';
  return raw
    .replace(/[_-]+/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function VenuePhotoTile({
  url,
  alt,
  featured = false,
}: {
  url: string;
  alt: string;
  featured?: boolean;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex items-center justify-center border ${
          featured ? 'h-56 sm:h-72 sm:col-span-2 sm:row-span-2' : 'h-34'
        }`}
        style={{
          borderRadius: 'var(--token-semantic-radii-card)',
          borderColor: 'var(--token-semantic-colors-border-subtle)',
          backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
          color: 'var(--token-semantic-colors-text-tertiary)',
        }}
      >
        <AppIcon name="compass" size={24} />
      </div>
    );
  }

  return (
    <div
      className={`overflow-hidden border ${
        featured ? 'h-56 sm:h-72 sm:col-span-2 sm:row-span-2' : 'h-34'
      }`}
      style={{
        borderRadius: 'var(--token-semantic-radii-card)',
        borderColor: 'var(--token-semantic-colors-border-subtle)',
        backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={url}
        alt={alt}
        loading={featured ? 'eager' : 'lazy'}
        onError={() => setFailed(true)}
        className="h-full w-full object-cover transition-transform duration-300 hover:scale-105"
      />
    </div>
  );
}

export default function BusinessDetailClientPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const region=useRegionStore(s=>s.regionCode),scope=getActiveQueryScope(),revision=getActiveQueryScopeRevision();
  const sameScope=()=>Boolean(user?._id&&scope.userId===user._id&&scope.region===region&&getActiveQueryScopeRevision()===revision);
  const businessId = typeof params.id === 'string' ? params.id : '';

  const slotSelectId = useId();
  const tripSelectId = useId();
  const reviewCommentId = useId();

  const [selectedService, setSelectedService] = useState<BusinessService | null>(null);
  const [serviceTypeFilter, setServiceTypeFilter] = useState<string>('ALL');

  const { data: business, isLoading, isError, refetch } = useBusinessDetail(businessId);
  const { data: services = [] } = useBusinessServices(businessId);
  const { data: offers = [] } = useBusinessOffers(businessId);
  const { data: reviews = [] } = useBusinessReviews(businessId);
  const { data: reviewSummary } = useReviewsSummary(businessId);
  const { data: catalogServices = [] } = usePublicBusinessServices(businessId);
  const { data: typedServices = [] } = usePublicBusinessServicesByType(
    businessId,
    serviceTypeFilter !== 'ALL' ? serviceTypeFilter : undefined,
  );
  const { data: tripsPages } = useMyTrips();

  const resolvedServices = useMemo(() => {
    if (serviceTypeFilter !== 'ALL') return typedServices;
    return catalogServices.length > 0 ? catalogServices : services;
  }, [serviceTypeFilter, typedServices, catalogServices, services]);

  const serviceTypeOptions = useMemo(() => {
    const base = catalogServices.length > 0 ? catalogServices : services;
    return Array.from(
      new Set(base.map((s) => String(s.serviceType || '').trim()).filter(Boolean)),
    );
  }, [catalogServices, services]);

  const createBooking = useCreateBookingRequest();
  const createReview = useCreateReview();
  const reportBusiness = useReportBusiness();
  const recordInteraction = useRecordInteraction();
  const startConversation = useStartTravelerConversation();
  const createHold = useCreateServiceHold();
  const releaseHold = useReleaseServiceHold();
  const reportReviewMutation = useReportReview();

  const trips = useMemo(
    () => tripsPages?.pages.flatMap((p) => p?.trips || []) ?? [],
    [tripsPages],
  );

  const [bookingModalOpen, setBookingModalOpen] = useState(false);
  const [checkIn, setCheckIn] = useState(
    () => searchParams.get('checkIn') || new Date().toISOString().slice(0, 10),
  );
  const [checkOut, setCheckOut] = useState(() => searchParams.get('checkOut') || '');
  const [guests, setGuests] = useState(() => searchParams.get('guests') || '2');
  const [units,setUnits]=useState('1');
  const unitsCount=/^[1-9][0-9]*$/.test(units)&&Number.isSafeInteger(Number(units))&&Number(units)<=100?Number(units):0;
  const guestCount=/^[1-9][0-9]*$/.test(guests)&&Number.isSafeInteger(Number(guests))&&Number(guests)<=1000?Number(guests):0;
  const [selectedTripId, setSelectedTripId] = useState('');
  const [selectedSlotId, setSelectedSlotId] = useState('');
  const [pickupLocation, setPickupLocation] = useState('');
  const [dropoffLocation, setDropoffLocation] = useState('');
  const [bookingNotes, setBookingNotes] = useState('');
  const [activeHold, setActiveHold] = useState<InventoryHold | null>(null);
  const [holdSecondsLeft, setHoldSecondsLeft] = useState<number>(0);

  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [reviewRating, setReviewRating] = useState<number>(5);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewComment, setReviewComment] = useState('');

  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportReason, setReportReason] = useState('Inaccurate listing info');
  const [reportDetails, setReportDetails] = useState('');
  const [reportReviewTargetId, setReportReviewTargetId] = useState<string | null>(null);
  const [reportReviewReason, setReportReviewReason] = useState('Spam or misleading review');

  const { data: availabilityData, isFetching: checkingAvailability,isError:availabilityError,refetch:retryAvailability } =
    useServiceAvailability(
      businessId,
      bookingModalOpen && checkIn && unitsCount>0 && sameScope() && business?.id===businessId && business.regionCode===region
        ? {
            serviceId: selectedService?.id,
            checkIn,
            checkOut: checkOut || undefined,
            unitsNeeded: unitsCount,
          }
        : undefined,
    );

  const { data: serviceBlueprint } = useServiceBlueprint(
    selectedService?.serviceType || undefined,
  );
  const { data: timeSlots = [] } = useServiceTimeSlots(
    selectedService?.id,
    checkIn ? { from: checkIn, to: checkOut || checkIn } : undefined,
  );

  useEffect(() => {
    if (!activeHold?.expiresAt) return undefined;
    const expiryMs = new Date(activeHold.expiresAt).getTime();
    const tick = () => {
      const diff = Math.max(0, Math.floor((expiryMs - Date.now()) / 1000));
      setHoldSecondsLeft(diff);
      if (diff <= 0) {
        setActiveHold(null);
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [activeHold]);

  const startingPrice = useMemo(()=>{
    const base=catalogServices.length>0?catalogServices:services;
    const prices=base.map(s=>verifiedServiceRate(s,businessId)).filter((r):r is {quote:false;amountMajor:number;currency:string}=>r!==null&&!r.quote);
    if(!prices.length||new Set(prices.map(p=>p.currency)).size!==1)return null;
    return prices.reduce((best,p)=>p.amountMajor<best.amountMajor?p:best);
  },[catalogServices,services,businessId]);

  const hasCached = Boolean(business);

  if (isLoading && !hasCached) {
    return (
      <div className="mx-auto max-w-6xl space-y-4">
        <Skeleton height={44} />
        <Skeleton height={240} />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-8">
            <Skeleton height={180} />
            <Skeleton height={240} />
          </div>
          <div className="lg:col-span-4">
            <Skeleton height={280} />
          </div>
        </div>
      </div>
    );
  }

  if (isError && !business) {
    return (
      <RetryErrorState
        title="Unable to Load Listing"
        message="We couldn't load this venue right now."
        onRetry={() => void refetch()}
      />
    );
  }

  if (!business) {
    return (
      <Card variant="outlined" padding="lg">
        <EmptyState
          icon="compass"
          title="Venue Not Found"
          description="This business listing may no longer be active in your selected region."
          actionLabel="Back to Explore"
          onAction={() => router.push('/discover')}
        />
      </Card>
    );
  }

  const isOwnerPreview = Boolean(
    business.isOwnedByCurrentUser ||
      (user?._id &&
        business.ownerMongoUserId &&
        business.ownerMongoUserId === user._id),
  );

  const schedulingMode = serviceBlueprint?.schedulingMode || 'DATE_RANGE';
  const latestSelectedService=selectedService?resolvedServices.find(s=>s.id===selectedService.id):undefined;
  const selectedRate=latestSelectedService?verifiedServiceRate(latestSelectedService,business.id):null;
  const directBookingEnabled=business.listingPaymentMode==='DIRECT'&&business.id===businessId&&business.regionCode===region&&business.status==='active'&&business.isOpen===true&&sameScope();
  const directRate=directBookingEnabled&&selectedRate&&!selectedRate.quote?selectedRate:null;
  const dateRange=serviceBlueprint?.schedulingMode==='DATE_RANGE';
  const dateProofRequest={businessId,serviceId:latestSelectedService?.id||'',checkIn,checkOut,unitsNeeded:unitsCount};
  const exactDateRange=validMarketplaceAvailabilityRequest(dateProofRequest);
  const checkedAt=Date.parse(availabilityData?.checkedAt||'');
  const provenAvailable=Boolean(dateRange&&exactDateRange&&directRate&&sameScope()&&!checkingAvailability&&!availabilityError&&
    availabilityData?.available===true&&availabilityData.currency===directRate.currency);
  // The hook already expires display proof; recheck wall clock only at explicit actions.
  const proofFresh=()=>provenAvailable&&freshInventoryTimestamp(checkedAt);
  const holdMatches=(hold:InventoryHold|null)=>Boolean(hold&&typeof hold.id==='string'&&hold.id.trim()&&sameScope()&&
    hold.regionCode===region&&hold.travelerUserId===user?._id&&hold.businessId===businessId&&hold.serviceId===latestSelectedService?.id&&
    hold.schedulingMode==='DATE_RANGE'&&hold.quantity===unitsCount&&hold.startAt===checkIn+'T00:00:00.000Z'&&hold.endAt===checkOut+'T00:00:00.000Z'&&
    hold.status==='ACTIVE'&&!hold.slotId);
  const canRequest=Boolean(directRate&&serviceBlueprint?.schedulingMode&&checkIn&&guestCount>0&&unitsCount>0&&
    (!dateRange||(exactDateRange&&((holdMatches(activeHold)&&holdSecondsLeft>0)||provenAvailable)))&&
    (schedulingMode!=='TIME_SLOT'||selectedSlotId)&&(!checkOut||checkOut>=checkIn));

  const photoUrls = (() => {
    const urls: string[] = [];
    if (business.coverImageUrl) urls.push(business.coverImageUrl);
    (business.media || []).forEach((m) => {
      if (m.url && !urls.includes(m.url)) urls.push(m.url);
    });
    return urls.slice(0, 5);
  })();

  const whatsappNum = (business.whatsappNumber || business.whatsapp || '').replace(
    /\D/g,
    '',
  );

  const handleOpenBooking = (service: BusinessService | null) => {
    if (isOwnerPreview) {
      showToast.info(
        'Owner Preview Mode',
        'You own this listing. Switch to Vendor Console to edit services or manage bookings.',
      );
      return;
    }
    if(!service){showToast.warning('Choose a service','Select one of the listed service packages before requesting a booking.');return;}
    const exact=resolvedServices.find(s=>s.id===service.id);
    const rate=exact?verifiedServiceRate(exact,business.id):null;
    if(!directBookingEnabled||!exact||!rate||rate.quote){showToast.warning('Service request unavailable','Contact the host for a confirmed price or quote.');return;}
    setSelectedService(exact);
    setSelectedSlotId('');
    setUnits('1');
    setActiveHold(null);
    setBookingModalOpen(true);
  };

  const handleLockHold = () => {
    if(!latestSelectedService?.id||!proofFresh()||!dateRange||createHold.isPending||activeHold)return;
    createHold.mutate(
      {
        serviceId: latestSelectedService.id,regionCode:region,
        payload: {
          businessId: business.id,
          schedulingMode,
          startAt: `${checkIn}T00:00:00.000Z`,
          endAt: `${checkOut}T00:00:00.000Z`,
          quantity: unitsCount,
          ttlMinutes: 10,
        },
      },
      {
        onSuccess: (res) => {
          const hold = (res as { data?: InventoryHold } | undefined)?.data;
          if(hold&&holdMatches(hold)&&unexpiredHold(hold.expiresAt)){
            setActiveHold(hold);showToast.success('Temporary inventory hold recorded','Final price and reservation confirmation are subject to server validation.');
          }else showToast.warning('Hold not confirmed','Check the availability before trying again.');
        },
        onError: (err: unknown) => {
          showToast.error(
            'Hold Unavailable',
            err instanceof Error ? err.message : 'Unable to lock inventory slot.',
          );
        },
      },
    );
  };

  const handleReleaseHold = () => {
    if (!activeHold?.id) return;
    releaseHold.mutate(activeHold.id, {
      onSuccess: () => {
        setActiveHold(null);
        showToast.info('Hold Released', 'Temporary inventory lock cleared.');
      },
    });
  };

  const handleCreateBooking = (e: React.FormEvent) => {
    e.preventDefault();
    if(!latestSelectedService||!canRequest||createBooking.isPending||createHold.isPending){showToast.warning('Choose an available service','A verified service, date, party size and inventory are required where applicable.');return;}
    if(schedulingMode==='TIME_SLOT'&&!selectedSlotId){showToast.warning('Choose a time slot','Select an available window.');return;}
    if(activeHold&&(!holdMatches(activeHold)||!unexpiredHold(activeHold.expiresAt))){showToast.warning('Hold expired or changed','Release or refresh your hold before sending the request.');return;}
    if(dateRange&&!activeHold&&!proofFresh()){showToast.warning('Check availability again','Current inventory evidence has expired.');return;}
    if (checkIn && checkOut && checkOut < checkIn) {
      showToast.warning(
        'Invalid Dates',
        'Check-out date cannot be earlier than check-in date.',
      );
      return;
    }

    const customInputs: Record<string, unknown> = {};
    if (selectedSlotId) customInputs.slotId = selectedSlotId;
    if (pickupLocation.trim()) customInputs.pickupLocation = pickupLocation.trim();
    if (dropoffLocation.trim()) customInputs.dropoffLocation = dropoffLocation.trim();

    createBooking.mutate(
      {
        businessId: business.id,regionCode:region,
        payload: {
          serviceId: latestSelectedService.id,
          bookingDate: checkIn,
          checkInDate: checkIn,
          checkOutDate: checkOut || undefined,
          guestCount,unitsCount,
          tripId: selectedTripId || undefined,
          holdId: activeHold?.id,
          blueprintId: latestSelectedService.blueprintId || undefined,
          notes: bookingNotes.trim() || undefined,
          ...(Object.keys(customInputs).length > 0 ? { customInputs } : {}),
        },
      },
      {
        onSuccess: (res) => {
          const newId =
            (res as { data?: { id?: string; _id?: string } } | undefined)?.data?.id ||
            (res as { data?: { id?: string; _id?: string } } | undefined)?.data?._id;
          setBookingModalOpen(false);
          setActiveHold(null);
          if(newId){showToast.success('Request received','This is a request, not a confirmed reservation.');router.push(`/bookings/${newId}`);}
          else{showToast.warning('Request not confirmed','Check your bookings before trying again.');router.push('/bookings');}
        },
        onError: (err: unknown) => {
          showToast.error(
            'Request Failed',
            err instanceof Error ? err.message : 'Unable to send booking request.',
          );
        },
      },
    );
  };

  const handleSubmitReview = (e: React.FormEvent) => {
    e.preventDefault();
    createReview.mutate(
      {
        businessId: business.id,
        payload: {
          rating: reviewRating,
          comment: [reviewTitle.trim(), reviewComment.trim()]
            .filter(Boolean)
            .join(' — '),
          provenance: 'DIRECT',
        },
      },
      {
        onSuccess: () => {
          setReviewModalOpen(false);
          setReviewTitle('');
          setReviewComment('');
          setReviewRating(5);
          showToast.success('Review Published', 'Thank you for rating this venue.');
        },
        onError: (err: unknown) => {
          showToast.fromError(err, 'Could not publish review');
        },
      },
    );
  };

  const handleSubmitReport = (e: React.FormEvent) => {
    e.preventDefault();
    reportBusiness.mutate(
      {
        id: business.id,
        reason: reportReason,
        details: reportDetails.trim() || undefined,
      },
      {
        onSuccess: () => {
          setReportModalOpen(false);
          setReportDetails('');
          showToast.info('Reported', 'Thank you for keeping marketplace listings accurate.');
        },
      },
    );
  };

  const handleMessageVendor = (service?:BusinessService) => {
    if (isOwnerPreview) {
      router.push('/vendor/inbox');
      return;
    }
    startConversation.mutate(
      {
        businessId: business.id,
        message: service ? `Hi ${business.businessName}, could you confirm the price and availability for ${service.serviceName||service.name||service.id}?` : `Hi ${business.businessName}, I have a question before booking.`,
      },
      {
        onSuccess: (res) => {
          const convId = res?.data?.conversation?.id;
          showToast.success('Conversation Started', 'Opening traveler-host chat.');
          if (convId) {
            router.push(`/vendor/inbox/${encodeURIComponent(convId)}?asTraveler=1`);
          } else {
            router.push('/vendor/inbox?asTraveler=1');
          }
        },
        onError: (err: unknown) => {
          showToast.error(
            'Inbox Error',
            err instanceof Error ? err.message : 'Unable to message host.',
          );
        },
      },
    );
  };

  const avgRating = reviewSummary?.averageRating ?? business.rating ?? 0;
  const reviewCount =
    reviewSummary?.totalReviews ?? business.counts?.reviews ?? reviews.length;
  const orgSummary = (
    business as { organization?: { slug?: string; displayName?: string } }
  ).organization;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5">
      {/* Top Utility Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          variant="outline"
          size="sm"
          onClick={() => router.back()}
          leftIcon={<AppIcon name="arrow-left" size={16} />}
        >
          Explore
        </Button>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => router.push(`/compare?ids=${encodeURIComponent(business.id)}`)}
            leftIcon={<AppIcon name="columns" size={14} />}
          >
            Compare
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setReportModalOpen(true)}
            leftIcon={<AppIcon name="flag" size={14} />}
          >
            Report
          </Button>
        </div>
      </div>

      {/* Owner Preview Notice */}
      {isOwnerPreview ? (
        <Card
          variant="outlined"
          padding="sm"
          style={{
            borderColor: 'var(--token-semantic-colors-interaction-primary-default)',
            backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AppIcon
                name="shield-check"
                size={16}
                color="var(--token-semantic-colors-interaction-primary-default)"
              />
              <Typography variant="bodySm" weight="semibold" color="textPrimary">
                Host Preview — self-booking is disabled for your own listing.
              </Typography>
            </div>
            <Button
              size="sm"
              variant="primary"
              onClick={() => router.push(`/vendor/businesses/${business.id}`)}
            >
              Manage Listing
            </Button>
          </div>
        </Card>
      ) : null}

      {/* Photo Gallery */}
      {photoUrls.length > 0 ? (
        <div
          className={`grid grid-cols-1 gap-2.5 ${
            photoUrls.length === 1
              ? 'sm:grid-cols-1'
              : photoUrls.length === 2
                ? 'sm:grid-cols-2'
                : 'sm:grid-cols-4'
          }`}
        >
          {photoUrls.map((url, idx) => (
            <VenuePhotoTile
              key={`${url}-${idx}`}
              url={url}
              alt={`${business.businessName} photo ${idx + 1}`}
              featured={photoUrls.length >= 3 && idx === 0}
            />
          ))}
        </div>
      ) : null}

      {/* Main 12-Column Detail & Sticky Booking Rail */}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        {/* Left 8 Columns: Overview, Offers, Services, Map & Reviews */}
        <div className="min-w-0 space-y-5 lg:col-span-8">
          {/* Hero Overview Card */}
          <Card
            variant="outlined"
            padding="lg"
            pattern="hero"
            patternDensity="minimal"
            className="space-y-3.5"
          >
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="info" size="sm">
                {formatEnumLabel(business.category)}
              </Badge>
              {String(business.verificationStatus || '').toLowerCase() === 'verified' ? (
                <Badge variant="success" size="sm">
                  Wakeru Verified
                </Badge>
              ) : null}
              {avgRating > 0 ? (
                <Badge variant="warning" size="sm">
                  ★ {avgRating.toFixed(1)} ({reviewCount}{' '}
                  {reviewCount === 1 ? 'review' : 'reviews'})
                </Badge>
              ) : null}
            </div>

            <div className="space-y-1">
              <Typography variant="h1" weight="bold" color="textPrimary">
                {business.businessName}
              </Typography>
              <div
                className="flex items-center gap-1.5 text-xs sm:text-sm"
                style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
              >
                <AppIcon name="map-pin" size={14} className="shrink-0" />
                <span>
                  {[business.address, business.city, business.country]
                    .filter(Boolean)
                    .join(', ')}
                </span>
              </div>
            </div>

            {business.description ? (
              <Typography
                variant="bodySm"
                color="textPrimary"
                className="leading-relaxed"
              >
                {business.description}
              </Typography>
            ) : null}

            {orgSummary?.slug ? (
              <div className="pt-1">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => router.push(`/discover/org/${orgSummary.slug}`)}
                  leftIcon={<AppIcon name="briefcase" size={14} />}
                >
                  Operator Portfolio: {orgSummary.displayName || orgSummary.slug}
                </Button>
              </div>
            ) : null}
          </Card>

          {/* Active Offers */}
          {offers.length > 0 ? (
            <Card variant="outlined" padding="md" className="space-y-3">
              <div className="flex items-center gap-2">
                <AppIcon
                  name="tag"
                  size={16}
                  color="var(--token-semantic-colors-feedback-success-text)"
                />
                <Typography variant="h3" weight="bold" color="textPrimary">
                  Active Offers ({offers.length})
                </Typography>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {offers.map((offer) => (
                  <div
                    key={offer.id}
                    className="space-y-1.5 border p-3.5"
                    style={{
                      borderRadius: 'var(--token-semantic-radii-control)',
                      borderColor: 'var(--token-semantic-colors-feedback-success-border)',
                      backgroundColor: 'var(--token-semantic-colors-feedback-success-background)',
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <Typography variant="bodySm" weight="bold" color="textPrimary">
                        {offer.title}
                      </Typography>
                      <Badge variant="success" size="sm">
                        {offer.discountType}
                      </Badge>
                    </div>
                    {offer.description ? (
                      <Typography variant="caption" color="textSecondary" className="block">
                        {offer.description}
                      </Typography>
                    ) : null}
                  </div>
                ))}
              </div>
            </Card>
          ) : null}

          {/* Bookable Services / Packages */}
          <Card variant="outlined" padding="md" className="space-y-4">
            <div id="available-service-packages" className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <Typography variant="h3" weight="bold" color="textPrimary">
                  Available service packages ({resolvedServices.length})
                </Typography>
                <Typography variant="caption" color="textSecondary">
                  Direct host pricing with zero OTA markups
                </Typography>
              </div>

              {serviceTypeOptions.length > 1 ? (
                <div className="flex flex-wrap gap-1.5">
                  {['ALL', ...serviceTypeOptions].map((st) => {
                    const active = serviceTypeFilter === st;
                    return (
                      <button
                        key={st}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setServiceTypeFilter(st)}
                        className="cursor-pointer rounded-full border px-3 py-1 text-xs font-semibold transition-colors"
                        style={{
                          borderColor: active
                            ? 'var(--token-semantic-colors-interaction-primary-default)'
                            : 'var(--token-semantic-colors-border-subtle)',
                          backgroundColor: active
                            ? 'var(--token-semantic-colors-interaction-primary-default)'
                            : 'var(--token-semantic-colors-surface-sunken)',
                          color: active
                            ? 'var(--token-semantic-colors-interaction-on-primary)'
                            : 'var(--token-semantic-colors-text-secondary)',
                        }}
                      >
                        {st === 'ALL' ? 'All' : formatEnumLabel(st)}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>

            {resolvedServices.length === 0 ? (
              <div
                className="flex flex-col items-center justify-center gap-2 border border-dashed px-4 py-7 text-center"
                style={{
                  borderRadius: 'var(--token-semantic-radii-control)',
                  borderColor: 'var(--token-semantic-colors-border-default)',
                  backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                }}
              >
                <Typography variant="bodySm" weight="semibold" color="textPrimary">
                  No bookable service packages are currently listed
                </Typography>
                <Typography variant="caption" color="textSecondary">
                  Contact the host to ask about available packages or a quote.
                </Typography>
                {!isOwnerPreview ? (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={()=>handleMessageVendor()}
                  >
                    Message host
                  </Button>
                ) : null}
              </div>
            ) : (
              <div className="space-y-2.5">
                {resolvedServices.map((svc) => {
                  const rate=verifiedServiceRate(svc,business.id);
                  return (
                    <div
                      key={svc.id}
                      className="flex flex-col justify-between gap-3 border p-3.5 transition-colors hover:bg-surface-muted sm:flex-row sm:items-center"
                      style={{
                        borderRadius: 'var(--token-semantic-radii-control)',
                        borderColor: 'var(--token-semantic-colors-border-subtle)',
                        backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                      }}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Typography variant="bodySm" weight="bold" color="textPrimary">
                            {svc.name || svc.serviceName || 'Service Package'}
                          </Typography>
                          {svc.serviceType ? (
                            <Badge variant="neutral" size="sm">
                              {formatEnumLabel(svc.serviceType)}
                            </Badge>
                          ) : null}
                        </div>
                        {svc.description ? (
                          <Typography variant="caption" color="textSecondary" className="block">
                            {svc.description}
                          </Typography>
                        ) : null}
                      </div>

                      <div className="flex shrink-0 items-center justify-between gap-3 border-t pt-2.5 sm:justify-end sm:border-t-0 sm:pt-0"
                        style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                      >
                        <div className="text-left sm:text-right tabular-nums" style={NUMERIC_STYLE}>
                          {rate&&!rate.quote ? (
                            <>
                              <Typography variant="body" weight="bold" color="textPrimary">
                                {formatCurrency(rate.amountMajor,rate.currency)}
                              </Typography>
                              {svc.priceUnit ? (
                                <Typography variant="caption" color="textTertiary" className="block">
                                  {formatEnumLabel(svc.priceUnit)}
                                </Typography>
                              ) : null}
                            </>
                          ) : (
                            <Typography variant="caption" weight="semibold" color="textSecondary">
                              {rate?.quote?'Quote on request':'Price unavailable'}
                            </Typography>
                          )}
                        </div>

                        {!isOwnerPreview ? (
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={directBookingEnabled&&rate&&!rate.quote?()=>handleOpenBooking(svc):()=>handleMessageVendor(svc)}
                          >
                            {directBookingEnabled&&rate&&!rate.quote?'Request booking':rate?.quote?'Request quote':'Ask host'}
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          {/* Location Map */}
          {typeof business.latitude === 'number' &&
          typeof business.longitude === 'number' ? (
            <VenueLocationMapCard
              venueName={business.businessName}
              category={String(business.category)}
              address={business.address}
              city={business.city}
              country={business.country}
              latitude={business.latitude}
              longitude={business.longitude}
              googleMapsUrl={business.googleMapsUrl}
              rating={avgRating}
              reviewCount={reviewCount}
            />
          ) : null}

          {/* Traveler Reviews */}
          <Card variant="outlined" padding="md" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <Typography variant="h3" weight="bold" color="textPrimary">
                  Traveler Reviews ({reviews.length})
                </Typography>
                {avgRating > 0 ? (
                  <Typography variant="caption" color="textSecondary">
                    Average rating ★ {avgRating.toFixed(1)} across {reviewCount}{' '}
                    {reviewCount === 1 ? 'review' : 'reviews'}
                  </Typography>
                ) : null}
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setReviewModalOpen(true)}
                leftIcon={<AppIcon name="pencil" size={13} />}
              >
                Write Review
              </Button>
            </div>

            {reviews.length === 0 ? (
              <div
                className="border border-dashed px-4 py-6 text-center text-xs"
                style={{
                  borderRadius: 'var(--token-semantic-radii-control)',
                  borderColor: 'var(--token-semantic-colors-border-default)',
                  backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                  color: 'var(--token-semantic-colors-text-secondary)',
                }}
              >
                No reviews yet for this listing. Be the first traveler to share feedback!
              </div>
            ) : (
              <div className="space-y-3">
                {reviews.map((rev) => (
                  <div
                    key={rev.id}
                    className="space-y-2 border p-3.5"
                    style={{
                      borderRadius: 'var(--token-semantic-radii-control)',
                      borderColor: 'var(--token-semantic-colors-border-subtle)',
                      backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                    }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Typography variant="bodySm" weight="bold" color="textPrimary">
                        {rev.title || 'Verified Stay Review'}
                      </Typography>
                      <div className="flex items-center gap-2">
                        <Badge variant="warning" size="sm">
                          {rev.rating} / 5 ★
                        </Badge>
                        <button
                          type="button"
                          onClick={() => {
                            setReportReviewReason('Spam or misleading review');
                            setReportReviewTargetId(rev.id);
                          }}
                          className="cursor-pointer text-[11px] font-medium hover:underline"
                          style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                        >
                          Report
                        </button>
                      </div>
                    </div>
                    {rev.comment ? (
                      <Typography variant="bodySm" color="textSecondary">
                        {rev.comment}
                      </Typography>
                    ) : null}
                    <Typography variant="caption" color="textTertiary" className="block">
                      {formatDate(rev.createdAt)} · {formatEnumLabel(rev.provenance)}
                    </Typography>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        {/* Right 4 Columns: Sticky Direct Booking & Contact Card */}
        <aside className="min-w-0 space-y-4 lg:sticky lg:top-4 lg:col-span-4">
          <Card variant="outlined" padding="md" className="space-y-4">
            <div className="space-y-1">
              <Typography variant="overline" weight="bold" color="textTertiary">
                DIRECT HOST BOOKING
              </Typography>
              {startingPrice ? (
                <div className="flex items-baseline gap-1.5 tabular-nums" style={NUMERIC_STYLE}>
                  <span
                    className="text-xs font-medium"
                    style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                  >
                    From
                  </span>
                  <span
                    className="text-2xl font-extrabold tracking-tight"
                    style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                  >
                    {formatCurrency(startingPrice.amountMajor, startingPrice.currency)}
                  </span>
                </div>
              ) : (
                <Typography variant="h3" weight="bold" color="textPrimary">
                  See service prices or request a quote
                </Typography>
              )}
              <Typography variant="caption" color="textSecondary">
                Request directly with {business.businessName}
              </Typography>
            </div>

            <div
              className="space-y-2 border-y py-3 text-xs"
              style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <span style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                  Services available
                </span>
                <span
                  className="font-bold tabular-nums"
                  style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                >
                  {resolvedServices.length}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                  Host verification
                </span>
                <Badge
                  variant={String(business.verificationStatus || '').toLowerCase() === 'verified' ? 'success' : 'neutral'}
                  size="sm"
                >
                  {String(business.verificationStatus || '').toLowerCase() === 'verified' ? 'Verified' : 'Standard'}
                </Badge>
              </div>
            </div>

            <div className="space-y-2">
              {!isOwnerPreview ? (
                <Button
                  variant="primary"
                  size="md"
                  fullWidth
                  onClick={()=>document.getElementById('available-service-packages')?.scrollIntoView({block:'start',behavior:'instant'})}
                  leftIcon={<AppIcon name="calendar" size={15} />}
                >
                  Choose a service
                </Button>
              ) : (
                <Button
                  variant="primary"
                  size="md"
                  fullWidth
                  onClick={() => router.push(`/vendor/businesses/${business.id}`)}
                >
                  Open Vendor Console
                </Button>
              )}

              <Button
                variant="outline"
                size="sm"
                fullWidth
                isLoading={startConversation.isPending}
                onClick={()=>handleMessageVendor()}
                leftIcon={<AppIcon name="message-circle" size={14} />}
              >
                {isOwnerPreview ? 'Open Vendor Inbox' : 'Message Host'}
              </Button>
            </div>

            {business.phone || whatsappNum ? (
              <div
                className="grid grid-cols-2 gap-2 border-t pt-3"
                style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
              >
                {business.phone ? (
                  <a
                    href={`tel:${business.phone}`}
                    onClick={() =>
                      recordInteraction.mutate({ id: business.id, type: 'call' })
                    }
                    className="inline-flex min-h-9 items-center justify-center gap-1.5 border px-3 py-1.5 text-xs font-semibold transition-colors hover:bg-surface-muted"
                    style={{
                      borderRadius: 'var(--token-semantic-radii-control)',
                      borderColor: 'var(--token-semantic-colors-border-default)',
                      backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                      color: 'var(--token-semantic-colors-text-primary)',
                    }}
                  >
                    <AppIcon name="phone" size={13} />
                    <span>Call</span>
                  </a>
                ) : null}

                {whatsappNum ? (
                  <a
                    href={`https://wa.me/${whatsappNum}`}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() =>
                      recordInteraction.mutate({ id: business.id, type: 'whatsapp' })
                    }
                    className="inline-flex min-h-9 items-center justify-center gap-1.5 border px-3 py-1.5 text-xs font-semibold transition-colors hover:bg-surface-muted"
                    style={{
                      borderRadius: 'var(--token-semantic-radii-control)',
                      borderColor: 'var(--token-semantic-colors-border-default)',
                      backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                      color: 'var(--token-semantic-colors-text-primary)',
                    }}
                  >
                    <AppIcon name="send" size={13} />
                    <span>WhatsApp</span>
                  </a>
                ) : null}
              </div>
            ) : null}
          </Card>
        </aside>
      </div>

      {/* Booking Modal */}
      <Modal
        isOpen={bookingModalOpen}
        onClose={() => {if(!createHold.isPending&&!createBooking.isPending)setBookingModalOpen(false);}}
        title={`Request Booking · ${selectedService?.name || selectedService?.serviceName || business.businessName}`}
        description="Confirm your dates, party size, and optional 10-minute inventory hold."
        size="lg"
        footer={
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setBookingModalOpen(false)} disabled={createHold.isPending||createBooking.isPending}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="venue-booking-form"
              variant="primary"
              size="sm"
              isLoading={createBooking.isPending}
              disabled={!canRequest||createHold.isPending}
            >
              Send Booking Request
            </Button>
          </div>
        }
      >
        <form id="venue-booking-form" onSubmit={handleCreateBooking} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Check-in / Start Date"
              type="date"
              value={checkIn}
              disabled={Boolean(activeHold)||createHold.isPending}
              onChangeText={(value)=>{setCheckIn(value);setSelectedSlotId('');}}
            />
            <Input
              label="Check-out / End Date"
              type="date"
              min={checkIn || undefined}
              value={checkOut}
              disabled={Boolean(activeHold)||createHold.isPending}
              onChangeText={setCheckOut}
            />
          </div>

          {schedulingMode === 'TIME_SLOT' && timeSlots.length > 0 ? (
            <div className="space-y-1.5">
              <label
                htmlFor={slotSelectId}
                className="block text-xs font-semibold"
                style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
              >
                Select Time Slot
              </label>
              <select
                id={slotSelectId}
                value={selectedSlotId}
                disabled={Boolean(activeHold)||createHold.isPending}
                onChange={(e) => setSelectedSlotId(e.target.value)}
                className="w-full border px-3 py-2 font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
                style={TOKEN_SELECT_STYLE}
              >
                <option value="">Choose available window...</option>
                {timeSlots
                  .filter((s) => !s.isBlocked && s.availableSeats > 0)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.slotDate} {s.startTime}
                      {s.endTime ? `–${s.endTime}` : ''} ({s.availableSeats} left)
                    </option>
                  ))}
              </select>
            </div>
          ) : null}

          {schedulingMode === 'ROUTE_DISPATCH' ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input
                label="Pickup Location"
                placeholder="Airport / Station / Hotel"
                value={pickupLocation}
                onChangeText={setPickupLocation}
              />
              <Input
                label="Drop-off Location"
                placeholder="Destination address"
                value={dropoffLocation}
                onChangeText={setDropoffLocation}
              />
            </div>
          ) : null}

          <Input label="Guests" type="number" min="1" max="1000" step="1" value={guests} onChangeText={setGuests} />
          {dateRange&&<Input label="Rooms / units" type="number" min="1" max="100" step="1" value={units} disabled={Boolean(activeHold)||createHold.isPending} onChangeText={setUnits}/>}
          {(!guestCount||!unitsCount)&&<p role="alert" className="text-sm text-secondary">Enter whole positive guest and unit counts.</p>}

          {dateRange&&checkIn ? (
            <div
              className="flex items-center justify-between border px-3.5 py-2.5 text-xs"
              style={{
                borderRadius: 'var(--token-semantic-radii-control)',
                borderColor: 'var(--token-semantic-colors-border-subtle)',
                backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
              }}
            >
              <Typography variant="caption" weight="semibold" color="textSecondary">
                Current inventory estimate · Not reserved
              </Typography>
              {checkingAvailability ? (
                <Badge variant="neutral" size="sm" label="Checking..." />
              ) : availabilityData&&availabilityData.currency===directRate?.currency ? (
                <Badge
                  variant={availabilityData.available === false ? 'danger' : 'success'}
                  size="sm"
                  label={
                    availabilityData.available === false
                      ? 'Limited / Unavailable'
                      : typeof availabilityData.availableUnits === 'number'
                        ? `${availabilityData.availableUnits} units indicated`
                        : 'Inventory indicated'
                  }
                />
              ) : (
                <><Badge variant="neutral" size="sm" label={checkOut ? 'Not verified' : 'Select end date'} />{exactDateRange&&<Button size="sm" variant="outline" type="button" onClick={()=>void retryAvailability()}>Check availability again</Button>}</>
              )}
            </div>
          ) : null}

          {/* Inventory Hold Bar */}
          {dateRange&&selectedService?.id ? (
            <div
              className="flex flex-wrap items-center justify-between gap-2 border p-3"
              style={{
                borderRadius: 'var(--token-semantic-radii-control)',
                borderColor: activeHold
                  ? 'var(--token-semantic-colors-feedback-success-border)'
                  : 'var(--token-semantic-colors-border-subtle)',
                backgroundColor: activeHold
                  ? 'var(--token-semantic-colors-feedback-success-background)'
                  : 'var(--token-semantic-colors-surface-sunken)',
              }}
            >
              <div>
                <Typography variant="caption" weight="bold" color="textPrimary" className="block">
                  {activeHold
                    ? `Inventory Hold Active (${Math.floor(holdSecondsLeft / 60)}m ${holdSecondsLeft % 60}s left)`
                    : 'Optional 10-Min Inventory Hold'}
                </Typography>
                <Typography variant="caption" color="textSecondary" className="block">
                  Locks selected dates &amp; capacity while submitting
                </Typography>
              </div>
              {activeHold ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  isLoading={releaseHold.isPending}
                  onClick={handleReleaseHold}
                >
                  Release Hold
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  isLoading={createHold.isPending}
                  disabled={!provenAvailable||!dateRange}
                  onClick={handleLockHold}
                >
                  Lock Slot
                </Button>
              )}
            </div>
          ) : null}

          {directRate?<div className="rounded-lg border border-default p-3 text-sm">
            <p className="font-semibold">Listed base rate: {formatCurrency(directRate.amountMajor,directRate.currency)} {formatEnumLabel(latestSelectedService?.priceUnit)}</p>
            <p className="mt-1 text-xs text-secondary">The total depends on server-confirmed dates, inventory and applicable fees. No payment is collected here.</p>
          </div>:<p role="alert" className="text-sm text-secondary">Current rate unavailable. Contact the host before requesting a reservation.</p>}
          {trips.length > 0 ? (
            <div className="space-y-1.5">
              <label
                htmlFor={tripSelectId}
                className="block text-xs font-semibold"
                style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
              >
                Link to Trip (Optional)
              </label>
              <select
                id={tripSelectId}
                value={selectedTripId}
                onChange={(e) => setSelectedTripId(e.target.value)}
                className="w-full border px-3 py-2 font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
                style={TOKEN_SELECT_STYLE}
              >
                <option value="">No trip linked</option>
                {trips.map((t) => (
                  <option key={t._id} value={t._id}>
                    {t.title}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          <Input
            label="Special Requests / Notes"
            placeholder="Arrival time, dietary needs, etc."
            value={bookingNotes}
            onChangeText={setBookingNotes}
          />
        </form>
      </Modal>

      {/* Review Modal */}
      <Modal
        isOpen={reviewModalOpen}
        onClose={() => setReviewModalOpen(false)}
        title="Write a Review"
        description={`Rate your experience at ${business.businessName}.`}
        footer={
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setReviewModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="venue-review-form"
              variant="primary"
              size="sm"
              isLoading={createReview.isPending}
            >
              Publish Review
            </Button>
          </div>
        }
      >
        <form id="venue-review-form" onSubmit={handleSubmitReview} className="space-y-4">
          <div className="space-y-1.5">
            <Typography variant="caption" weight="semibold" color="textSecondary">
              Rating ({reviewRating} / 5)
            </Typography>
            <div className="flex gap-2">
              {[1, 2, 3, 4, 5].map((star) => {
                const filled = star <= reviewRating;
                return (
                  <button
                    key={star}
                    type="button"
                    aria-pressed={reviewRating === star}
                    onClick={() => setReviewRating(star)}
                    className="inline-flex h-10 w-10 cursor-pointer items-center justify-center border transition-colors"
                    style={{
                      borderRadius: 'var(--token-semantic-radii-control)',
                      borderColor: filled
                        ? 'var(--token-semantic-colors-feedback-warning-border)'
                        : 'var(--token-semantic-colors-border-default)',
                      backgroundColor: filled
                        ? 'var(--token-semantic-colors-feedback-warning-background)'
                        : 'var(--token-semantic-colors-surface-sunken)',
                      color: filled
                        ? 'var(--token-semantic-colors-feedback-warning-text)'
                        : 'var(--token-semantic-colors-text-tertiary)',
                    }}
                  >
                    <AppIcon name="star" size={16} />
                  </button>
                );
              })}
            </div>
          </div>

          <Input
            label="Headline"
            placeholder="Memorable hospitality!"
            value={reviewTitle}
            onChangeText={setReviewTitle}
          />

          <div className="space-y-1.5">
            <label
              htmlFor={reviewCommentId}
              className="block text-xs font-semibold"
              style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
            >
              Comment
            </label>
            <textarea
              id={reviewCommentId}
              rows={3}
              placeholder="Share what stood out during your visit..."
              value={reviewComment}
              onChange={(e) => setReviewComment(e.target.value)}
              className="w-full border px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2"
              style={TEXTAREA_STYLE}
            />
          </div>
        </form>
      </Modal>

      {/* Report Listing Modal */}
      <Modal
        isOpen={reportModalOpen}
        onClose={() => setReportModalOpen(false)}
        title="Report Listing"
        footer={
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setReportModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="venue-report-form"
              variant="danger"
              size="sm"
              isLoading={reportBusiness.isPending}
            >
              Submit Report
            </Button>
          </div>
        }
      >
        <form id="venue-report-form" onSubmit={handleSubmitReport} className="space-y-4">
          <Input
            label="Reason"
            value={reportReason}
            onChangeText={setReportReason}
          />
          <Input
            label="Details (Optional)"
            placeholder="Describe what needs review..."
            value={reportDetails}
            onChangeText={setReportDetails}
          />
        </form>
      </Modal>

      {/* Report Review Modal */}
      <Modal
        isOpen={Boolean(reportReviewTargetId)}
        onClose={() => setReportReviewTargetId(null)}
        title="Report Review"
        footer={
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setReportReviewTargetId(null)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="review-report-form"
              variant="danger"
              size="sm"
              isLoading={reportReviewMutation.isPending}
            >
              Flag Review
            </Button>
          </div>
        }
      >
        <form
          id="review-report-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!reportReviewTargetId) return;
            reportReviewMutation.mutate(
              {
                reviewId: reportReviewTargetId,
                reason: reportReviewReason.trim() || 'Inappropriate content',
              },
              {
                onSuccess: () => {
                  setReportReviewTargetId(null);
                  showToast.success('Reported', 'Review flagged for moderation.');
                },
                onError: (err) => showToast.fromError(err, 'Report Failed'),
              },
            );
          }}
          className="space-y-4"
        >
          <Input
            label="Reason"
            value={reportReviewReason}
            onChangeText={setReportReviewReason}
            required
          />
        </form>
      </Modal>
    </div>
  );
}
// 'use client';

// import React, { useEffect, useMemo, useState } from 'react';
// import { useParams, useRouter, useSearchParams } from 'next/navigation';
// import { useAuth } from '@/features/auth/AuthContext';
// import {
//   useBusinessDetail,
//   useBusinessOffers,
//   useBusinessReviews,
//   useBusinessServices,
//   useCreateBookingRequest,
//   useCreateReview,
//   useCreateServiceHold,
//   usePublicBusinessServices,
//   usePublicBusinessServicesByType,
//   useRecordInteraction,
//   useReleaseServiceHold,
//   useReportBusiness,
//   useReportReview,
//   useReviewsSummary,
//   useServiceAvailability,
//   useServiceBlueprint,
//   useServiceTimeSlots,
//   useStartTravelerConversation,
// } from '@/hooks/useLocal';
// import { useMyTrips } from '@/hooks/useTrips';
// import { formatCurrency, formatDate } from '@/lib/formatters';
// import { showToast } from '@/stores/toast.store';
// import type { BusinessService, InventoryHold } from '@/types/local.types';
// import { AppIcon } from '@/design-system/components/AppIcon';
// import { Badge } from '@/design-system/components/Badge';
// import { Button } from '@/design-system/components/Button';
// import { Card } from '@/design-system/components/Card';
// import { EmptyState, RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
// import { GlassCard } from '@/design-system/components/GlassCard';
// import { Input } from '@/design-system/components/Input';
// import { Modal } from '@/design-system/components/Modal';
// import { Typography } from '@/design-system/components/Typography';
// import { VenueLocationMapCard } from '@/design-system/components/VenueLocationMapCard';

// export default function BusinessDetailClientPage() {
//   const params = useParams();
//   const router = useRouter();
//   const searchParams = useSearchParams();
//   const { user } = useAuth();
//   const businessId = typeof params.id === 'string' ? params.id : '';

//   const [selectedService, setSelectedService] = useState<BusinessService | null>(null);

//   const [serviceTypeFilter, setServiceTypeFilter] = useState<string>('ALL');

//   const { data: business, isLoading, isError, refetch } = useBusinessDetail(businessId);
//   const { data: services = [] } = useBusinessServices(businessId);
//   const { data: offers = [] } = useBusinessOffers(businessId);
//   const { data: reviews = [] } = useBusinessReviews(businessId);
//   const { data: reviewSummary } = useReviewsSummary(businessId);
//   const { data: catalogServices = [] } = usePublicBusinessServices(businessId);
//   const { data: typedServices = [] } = usePublicBusinessServicesByType(
//     businessId,
//     serviceTypeFilter !== 'ALL' ? serviceTypeFilter : undefined,
//   );
//   const { data: tripsPages } = useMyTrips();

//   const resolvedServices = useMemo(() => {
//     if (serviceTypeFilter !== 'ALL') return typedServices;
//     return catalogServices.length > 0 ? catalogServices : services;
//   }, [serviceTypeFilter, typedServices, catalogServices, services]);

//   const serviceTypeOptions = useMemo(() => {
//     const base = catalogServices.length > 0 ? catalogServices : services;
//     const types = Array.from(
//       new Set(base.map((s) => String(s.serviceType || '').trim()).filter(Boolean)),
//     );
//     return types;
//   }, [catalogServices, services]);

//   const createBooking = useCreateBookingRequest();
//   const createReview = useCreateReview();
//   const reportBusiness = useReportBusiness();
//   const recordInteraction = useRecordInteraction();
//   const startConversation = useStartTravelerConversation();
//   const createHold = useCreateServiceHold();
//   const releaseHold = useReleaseServiceHold();
//   const reportReviewMutation = useReportReview();

//   const trips = useMemo(
//     () => tripsPages?.pages.flatMap((p) => p?.trips || []) ?? [],
//     [tripsPages],
//   );

//   const [bookingModalOpen, setBookingModalOpen] = useState(false);
//   const [checkIn, setCheckIn] = useState(
//     () => searchParams.get('checkIn') || new Date().toISOString().slice(0, 10),
//   );
//   const [checkOut, setCheckOut] = useState(() => searchParams.get('checkOut') || '');
//   const [guests, setGuests] = useState(() => searchParams.get('guests') || '2');
//   const [selectedTripId, setSelectedTripId] = useState('');
//   const [selectedSlotId, setSelectedSlotId] = useState('');
//   const [pickupLocation, setPickupLocation] = useState('');
//   const [dropoffLocation, setDropoffLocation] = useState('');
//   const [bookingNotes, setBookingNotes] = useState('');
//   const [priceDetailsOpen, setPriceDetailsOpen] = useState(false);
//   const [activeHold, setActiveHold] = useState<InventoryHold | null>(null);
//   const [holdSecondsLeft, setHoldSecondsLeft] = useState<number>(0);

//   const [reviewModalOpen, setReviewModalOpen] = useState(false);
//   const [reviewRating, setReviewRating] = useState('5');
//   const [reviewTitle, setReviewTitle] = useState('');
//   const [reviewComment, setReviewComment] = useState('');

//   const [reportModalOpen, setReportModalOpen] = useState(false);
//   const [reportReason, setReportReason] = useState('Inaccurate listing info');
//   const [reportDetails, setReportDetails] = useState('');
//   const [reportReviewTargetId, setReportReviewTargetId] = useState<string | null>(null);
//   const [reportReviewReason, setReportReviewReason] = useState('Spam or misleading review');

//   const { data: availabilityData, isFetching: checkingAvailability } =
//     useServiceAvailability(
//       businessId,
//       bookingModalOpen && checkIn
//         ? {
//             serviceId: selectedService?.id,
//             checkIn,
//             checkOut: checkOut || undefined,
//             unitsNeeded: 1,
//           }
//         : undefined,
//     );

//   const { data: serviceBlueprint } = useServiceBlueprint(
//     selectedService?.serviceType || undefined,
//   );
//   const { data: timeSlots = [] } = useServiceTimeSlots(
//     selectedService?.id,
//     checkIn ? { from: checkIn, to: checkOut || checkIn } : undefined,
//   );

//   useEffect(() => {
//     if (!activeHold?.expiresAt) return undefined;
//     const expiryMs = new Date(activeHold.expiresAt).getTime();
//     const tick = () => {
//       const diff = Math.max(0, Math.floor((expiryMs - Date.now()) / 1000));
//       setHoldSecondsLeft(diff);
//       if (diff <= 0) {
//         setActiveHold(null);
//       }
//     };
//     tick();
//     const id = window.setInterval(tick, 1000);
//     return () => window.clearInterval(id);
//   }, [activeHold]);

//   const hasCached = Boolean(business);

//   if (isLoading && !hasCached) {
//     return (
//       <div className="mx-auto max-w-5xl space-y-4">
//         <Skeleton height={48} />
//         <Skeleton height={220} />
//         <Skeleton height={260} />
//       </div>
//     );
//   }

//   if (isError && !business) {
//     return (
//       <RetryErrorState
//         title="Unable to Load Listing"
//         message="We couldn't load this venue right now."
//         onRetry={() => void refetch()}
//       />
//     );
//   }

//   if (!business) {
//     return (
//       <Card variant="outlined" padding="lg">
//         <EmptyState
//           icon="compass"
//           title="Venue Not Found"
//           description="This business listing may no longer be active in your selected region."
//           actionLabel="Back to Explore"
//           onAction={() => router.push('/discover')}
//         />
//       </Card>
//     );
//   }

//   const isOwnerPreview = Boolean(
//     business.isOwnedByCurrentUser ||
//       (user?._id &&
//         business.ownerMongoUserId &&
//         business.ownerMongoUserId === user._id),
//   );

//   const schedulingMode = serviceBlueprint?.schedulingMode || 'DATE_RANGE';
//   const unitPriceMinor =
//     selectedService?.basePriceMinor ?? selectedService?.priceMinor ?? 0;
//   const serviceCurrency =
//     selectedService?.currency || business.currency || 'INR';
//   const durationDays = (() => {
//     if (!checkIn || !checkOut) return 1;
//     const diffMs = new Date(checkOut).getTime() - new Date(checkIn).getTime();
//     return Math.max(1, Math.round(diffMs / 86_400_000));
//   })();
//   const subtotalMajor = (unitPriceMinor / 100) * durationDays;
//   const estimatedTaxMajor = Math.round(subtotalMajor * 0.12 * 100) / 100;
//   const estimatedTotalMajor = subtotalMajor + estimatedTaxMajor;

//   const photoUrls = (() => {
//     const urls: string[] = [];
//     if (business.coverImageUrl) urls.push(business.coverImageUrl);
//     (business.media || []).forEach((m) => {
//       if (m.url && !urls.includes(m.url)) urls.push(m.url);
//     });
//     return urls.slice(0, 6);
//   })();

//   const whatsappNum = (business.whatsappNumber || business.whatsapp || '').replace(
//     /\D/g,
//     '',
//   );

//   const handleOpenBooking = (service: BusinessService | null) => {
//     if (isOwnerPreview) {
//       showToast.info(
//         'Owner Preview Mode',
//         'You own this listing. Switch to Vendor Console to edit services or manage bookings.',
//       );
//       return;
//     }
//     setSelectedService(service);
//     setSelectedSlotId('');
//     setActiveHold(null);
//     setBookingModalOpen(true);
//   };

//   const handleLockHold = () => {
//     if (!selectedService?.id) return;
//     createHold.mutate(
//       {
//         serviceId: selectedService.id,
//         payload: {
//           businessId: business.id,
//           schedulingMode,
//           startAt: `${checkIn}T00:00:00.000Z`,
//           endAt: `${checkOut || checkIn}T23:59:59.000Z`,
//           slotId: selectedSlotId || undefined,
//           quantity: 1,
//           ttlMinutes: 10,
//         },
//       },
//       {
//         onSuccess: (res) => {
//           const hold = (
//             res as { data?: InventoryHold } | undefined
//           )?.data;
//           if (hold?.id) {
//             setActiveHold(hold);
//             showToast.success('Inventory Reserved', 'Price & capacity locked for 10 minutes.');
//           }
//         },
//         onError: (err: unknown) => {
//           showToast.error(
//             'Hold Unavailable',
//             err instanceof Error ? err.message : 'Unable to lock inventory slot.',
//           );
//         },
//       },
//     );
//   };

//   const handleReleaseHold = () => {
//     if (!activeHold?.id) return;
//     releaseHold.mutate(activeHold.id, {
//       onSuccess: () => {
//         setActiveHold(null);
//         showToast.info('Hold Released', 'Temporary inventory lock cleared.');
//       },
//     });
//   };

//   const handleCreateBooking = (e: React.FormEvent) => {
//     e.preventDefault();
//     const guestCount = Math.max(1, Number.parseInt(guests || '1', 10) || 1);
//     const customInputs: Record<string, unknown> = {};
//     if (selectedSlotId) customInputs.slotId = selectedSlotId;
//     if (pickupLocation.trim()) customInputs.pickupLocation = pickupLocation.trim();
//     if (dropoffLocation.trim()) customInputs.dropoffLocation = dropoffLocation.trim();

//     createBooking.mutate(
//       {
//         businessId: business.id,
//         payload: {
//           serviceId: selectedService?.id,
//           bookingDate: checkIn,
//           checkInDate: checkIn,
//           checkOutDate: checkOut || undefined,
//           guestCount,
//           tripId: selectedTripId || undefined,
//           holdId: activeHold?.id,
//           blueprintId: selectedService?.blueprintId || undefined,
//           notes: bookingNotes.trim() || undefined,
//           ...(Object.keys(customInputs).length > 0 ? { customInputs } : {}),
//         },
//       },
//       {
//         onSuccess: (res) => {
//           const newId =
//             (res as { data?: { id?: string; _id?: string } } | undefined)?.data?.id ||
//             (res as { data?: { id?: string; _id?: string } } | undefined)?.data?._id;
//           setBookingModalOpen(false);
//           setActiveHold(null);
//           showToast.success('Request Sent', 'Your booking request has been submitted.');
//           if (newId) {
//             router.push(`/bookings/${newId}`);
//           } else {
//             router.push('/bookings');
//           }
//         },
//         onError: (err: unknown) => {
//           showToast.error(
//             'Request Failed',
//             err instanceof Error ? err.message : 'Unable to send booking request.',
//           );
//         },
//       },
//     );
//   };

//   const handleSubmitReview = (e: React.FormEvent) => {
//     e.preventDefault();
//     createReview.mutate(
//       {
//         businessId: business.id,
//         payload: {
//           rating: Number.parseInt(reviewRating, 10) || 5,
//           comment: [reviewTitle.trim(), reviewComment.trim()]
//             .filter(Boolean)
//             .join(' — '),
//           provenance: 'DIRECT',
//         },
//       },
//       {
//         onSuccess: () => {
//           setReviewModalOpen(false);
//           setReviewTitle('');
//           setReviewComment('');
//           showToast.success('Review Published', 'Thank you for rating this venue.');
//         },
//       },
//     );
//   };

//   const handleSubmitReport = (e: React.FormEvent) => {
//     e.preventDefault();
//     reportBusiness.mutate(
//       {
//         id: business.id,
//         reason: reportReason,
//         details: reportDetails.trim() || undefined,
//       },
//       {
//         onSuccess: () => {
//           setReportModalOpen(false);
//           setReportDetails('');
//           showToast.info('Reported', 'Thank you for keeping marketplace listings accurate.');
//         },
//       },
//     );
//   };

//   const handleMessageVendor = () => {
//     if (isOwnerPreview) {
//       router.push('/vendor/inbox');
//       return;
//     }
//     startConversation.mutate(
//       {
//         businessId: business.id,
//         message: `Hi ${business.businessName}, I have a question before booking.`,
//       },
//       {
//         onSuccess: (res) => {
//           const convId = res?.data?.conversation?.id;
//           showToast.success('Conversation Started', 'Opening traveler-host chat.');
//           if (convId) {
//             router.push(`/vendor/inbox/${encodeURIComponent(convId)}?asTraveler=1`);
//           } else {
//             router.push('/vendor/inbox?asTraveler=1');
//           }
//         },
//         onError: (err: unknown) => {
//           showToast.error(
//             'Inbox Error',
//             err instanceof Error ? err.message : 'Unable to message host.',
//           );
//         },
//       },
//     );
//   };

//   const avgRating = reviewSummary?.averageRating ?? business.rating ?? 0;
//   const reviewCount =
//     reviewSummary?.totalReviews ?? business.counts?.reviews ?? reviews.length;
//   const orgSummary = (
//     business as { organization?: { slug?: string; displayName?: string } }
//   ).organization;

//   return (
//     <div className="mx-auto max-w-5xl space-y-6">
//       <div className="flex flex-wrap items-center justify-between gap-3">
//         <Button
//           variant="ghost"
//           size="sm"
//           onClick={() => router.back()}
//           leftIcon={<AppIcon name="arrow-left" size={18} />}
//         >
//           Explore
//         </Button>

//         <div className="flex flex-wrap gap-2">
//           <Button
//             variant="outline"
//             size="sm"
//             onClick={() => router.push(`/compare?ids=${encodeURIComponent(business.id)}`)}
//           >
//             Compare
//           </Button>
//           {business.phone && (
//             <a
//               href={`tel:${business.phone}`}
//               onClick={() =>
//                 recordInteraction.mutate({ id: business.id, type: 'call' })
//               }
//               className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold"
//               style={{
//                 borderColor: 'var(--token-semantic-colors-border)',
//                 color: 'var(--token-semantic-colors-text-primary)',
//               }}
//             >
//               <AppIcon name="phone" size={14} />
//               Call
//             </a>
//           )}
//           {whatsappNum && (
//             <a
//               href={`https://wa.me/${whatsappNum}`}
//               target="_blank"
//               rel="noreferrer"
//               onClick={() =>
//                 recordInteraction.mutate({ id: business.id, type: 'whatsapp' })
//               }
//               className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold"
//               style={{
//                 borderColor: 'var(--token-semantic-colors-border)',
//                 color: 'var(--token-semantic-colors-text-primary)',
//               }}
//             >
//               WhatsApp
//             </a>
//           )}
//           <Button
//             variant="outline"
//             size="sm"
//             isLoading={startConversation.isPending}
//             onClick={handleMessageVendor}
//           >
//             {isOwnerPreview ? 'Open Vendor Inbox' : 'Message Host'}
//           </Button>
//           <Button
//             variant="ghost"
//             size="sm"
//             onClick={() => setReportModalOpen(true)}
//           >
//             Report
//           </Button>
//         </div>
//       </div>

//       {isOwnerPreview && (
//         <Card variant="outlined" padding="md">
//           <div className="flex flex-wrap items-center justify-between gap-3">
//             <Typography variant="bodySm" weight="semibold" color="textPrimary">
//               Host Preview — self-booking is disabled for your own listing.
//             </Typography>
//             <Button
//               size="sm"
//               variant="primary"
//               onClick={() => router.push(`/vendor/businesses/${business.id}`)}
//             >
//               Manage Listing
//             </Button>
//           </div>
//         </Card>
//       )}

//       {/* Photo Gallery */}
//       {photoUrls.length > 0 && (
//         <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
//           {photoUrls.map((url, idx) => (
//             <div
//               key={`${url}-${idx}`}
//               className="h-48 overflow-hidden rounded-2xl border"
//               style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
//             >
//               {/* eslint-disable-next-line @next/next/no-img-element */}
//               <img
//                 src={url}
//                 alt={`${business.businessName} photo ${idx + 1}`}
//                 className="h-full w-full object-cover"
//               />
//             </div>
//           ))}
//         </div>
//       )}

//       {/* Hero Overview */}
//       <GlassCard variant="prominent" padding="lg">
//         <div className="space-y-4">
//           <div className="flex flex-wrap items-center gap-2">
//             <Badge variant="default" size="sm">
//               {String(business.category).toUpperCase()}
//             </Badge>
//             {business.verificationStatus === 'VERIFIED' && (
//               <Badge variant="success" size="sm">
//                 Wakeru Verified
//               </Badge>
//             )}
//             {avgRating > 0 && (
//               <Badge variant="info" size="sm">
//                 ★ {avgRating.toFixed(1)} ({reviewCount} reviews)
//               </Badge>
//             )}
//           </div>

//           <Typography variant="h1" weight="bold" color="textPrimary">
//             {business.businessName}
//           </Typography>

//           <Typography variant="body" color="textSecondary">
//             {business.address ? `${business.address}, ` : ''}
//             {business.city}, {business.country}
//           </Typography>

//           {business.description && (
//             <Typography variant="body" color="textPrimary">
//               {business.description}
//             </Typography>
//           )}

//           {orgSummary?.slug && (
//             <Button
//               variant="outline"
//               size="sm"
//               onClick={() => router.push(`/discover/org/${orgSummary.slug}`)}
//             >
//               Operator Portfolio: {orgSummary.displayName || orgSummary.slug}
//             </Button>
//           )}
//         </div>
//       </GlassCard>

//       {/* Offers */}
//       {offers.length > 0 && (
//         <Card variant="outlined" padding="md" className="space-y-3">
//           <Typography variant="h3" weight="bold" color="textPrimary">
//             Active Offers
//           </Typography>
//           <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
//             {offers.map((offer) => (
//               <div
//                 key={offer.id}
//                 className="rounded-xl border p-3"
//                 style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
//               >
//                 <div className="flex items-center justify-between gap-2">
//                   <Typography variant="body" weight="bold" color="textPrimary">
//                     {offer.title}
//                   </Typography>
//                   <Badge variant="success" size="sm">
//                     {offer.discountType}
//                   </Badge>
//                 </div>
//                 {offer.description && (
//                   <Typography variant="caption" color="textSecondary" className="mt-1">
//                     {offer.description}
//                   </Typography>
//                 )}
//               </div>
//             ))}
//           </div>
//         </Card>
//       )}

//       {/* Services / Rooms */}
//       <Card variant="outlined" padding="md" className="space-y-4">
//         <div className="flex flex-wrap items-center justify-between gap-2">
//           <Typography variant="h3" weight="bold" color="textPrimary">
//             Bookable Services ({resolvedServices.length})
//           </Typography>
//           <div className="flex flex-wrap items-center gap-2">
//             {serviceTypeOptions.length > 1 && (
//               <div className="flex flex-wrap gap-1">
//                 {['ALL', ...serviceTypeOptions].map((st) => (
//                   <Button
//                     key={st}
//                     size="sm"
//                     variant={serviceTypeFilter === st ? 'primary' : 'outline'}
//                     onClick={() => setServiceTypeFilter(st)}
//                   >
//                     {st === 'ALL' ? 'All' : st.replace(/_/g, ' ')}
//                   </Button>
//                 ))}
//               </div>
//             )}
//             {!isOwnerPreview && (
//               <Button variant="primary" size="sm" onClick={() => handleOpenBooking(null)}>
//                 Request Custom Booking
//               </Button>
//             )}
//           </div>
//         </div>

//         {resolvedServices.length === 0 ? (
//           <Typography variant="caption" color="textSecondary">
//             Send a custom booking inquiry using the button above.
//           </Typography>
//         ) : (
//           <div className="space-y-3">
//             {resolvedServices.map((svc) => {
//               const priceMajor =
//                 (svc.basePriceMinor ?? svc.priceMinor ?? 0) / 100;
//               return (
//                 <div
//                   key={svc.id}
//                   className="flex flex-wrap items-center justify-between gap-4 rounded-xl border p-3"
//                   style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
//                 >
//                   <div className="space-y-1">
//                     <Typography variant="body" weight="bold" color="textPrimary">
//                       {svc.name || svc.serviceName || 'Service Package'}
//                     </Typography>
//                     {svc.description && (
//                       <Typography variant="caption" color="textSecondary">
//                         {svc.description}
//                       </Typography>
//                     )}
//                   </div>

//                   <div className="flex items-center gap-3 tabular-nums">
//                     {priceMajor > 0 && (
//                       <Typography variant="body" weight="bold" color="textPrimary">
//                         {formatCurrency(priceMajor, svc.currency || 'INR')}
//                       </Typography>
//                     )}
//                     {!isOwnerPreview && (
//                       <Button
//                         variant="primary"
//                         size="sm"
//                         onClick={() => handleOpenBooking(svc)}
//                       >
//                         Book
//                       </Button>
//                     )}
//                   </div>
//                 </div>
//               );
//             })}
//           </div>
//         )}
//       </Card>

//       {/* Location Map */}
//       {typeof business.latitude === 'number' &&
//         typeof business.longitude === 'number' && (
//           <VenueLocationMapCard
//             venueName={business.businessName}
//             category={String(business.category)}
//             address={business.address}
//             city={business.city}
//             country={business.country}
//             latitude={business.latitude}
//             longitude={business.longitude}
//             googleMapsUrl={business.googleMapsUrl}
//             rating={avgRating}
//             reviewCount={reviewCount}
//           />
//         )}

//       {/* Reviews */}
//       <Card variant="outlined" padding="md" className="space-y-4">
//         <div className="flex items-center justify-between">
//           <Typography variant="h3" weight="bold" color="textPrimary">
//             Traveler Reviews ({reviews.length})
//           </Typography>
//           <Button variant="outline" size="sm" onClick={() => setReviewModalOpen(true)}>
//             Write Review
//           </Button>
//         </div>

//         {reviews.length === 0 ? (
//           <Typography variant="caption" color="textSecondary">
//             No reviews yet for this listing.
//           </Typography>
//         ) : (
//           <div className="space-y-3">
//             {reviews.map((rev) => (
//               <div
//                 key={rev.id}
//                 className="rounded-xl border p-3"
//                 style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
//               >
//                 <div className="flex items-center justify-between gap-2">
//                   <Typography variant="body" weight="semibold" color="textPrimary">
//                     {rev.title || 'Verified Stay Review'}
//                   </Typography>
//                   <div className="flex items-center gap-2">
//                     <Badge variant="success" size="sm">
//                       {rev.rating} / 5 ★
//                     </Badge>
//                     <Button
//                       variant="ghost"
//                       size="sm"
//                       onClick={() => {
//                         setReportReviewReason('Spam or misleading review');
//                         setReportReviewTargetId(rev.id);
//                       }}
//                     >
//                       Report
//                     </Button>
//                   </div>
//                 </div>
//                 {rev.comment && (
//                   <Typography variant="body" color="textSecondary" className="mt-1">
//                     {rev.comment}
//                   </Typography>
//                 )}
//                 <Typography variant="caption" color="textSecondary" className="mt-1">
//                   {formatDate(rev.createdAt)} · {rev.provenance}
//                 </Typography>
//               </div>
//             ))}
//           </div>
//         )}
//       </Card>

//       {/* Booking Modal */}
//       <Modal
//         isOpen={bookingModalOpen}
//         onClose={() => setBookingModalOpen(false)}
//         title={`Request Booking · ${selectedService?.name || selectedService?.serviceName || business.businessName}`}
//       >
//         <form onSubmit={handleCreateBooking} className="space-y-4">
//           <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
//             <Input
//               label="Check-in / Start Date"
//               type="date"
//               value={checkIn}
//               onChangeText={setCheckIn}
//             />
//             <Input
//               label="Check-out / End Date"
//               type="date"
//               value={checkOut}
//               onChangeText={setCheckOut}
//             />
//           </div>

//           {schedulingMode === 'TIME_SLOT' && timeSlots.length > 0 && (
//             <div className="space-y-1.5">
//               <label className="block text-xs font-semibold text-text-secondary">
//                 Select Time Slot
//               </label>
//               <select
//                 value={selectedSlotId}
//                 onChange={(e) => setSelectedSlotId(e.target.value)}
//                 className="w-full rounded-xl border px-3 py-2 text-sm"
//                 style={{
//                   borderColor: 'var(--token-semantic-colors-border)',
//                   backgroundColor: 'var(--token-semantic-colors-surface)',
//                   color: 'var(--token-semantic-colors-text-primary)',
//                 }}
//               >
//                 <option value="">Choose available window...</option>
//                 {timeSlots
//                   .filter((s) => !s.isBlocked && s.availableSeats > 0)
//                   .map((s) => (
//                     <option key={s.id} value={s.id}>
//                       {s.slotDate} {s.startTime}
//                       {s.endTime ? `–${s.endTime}` : ''} ({s.availableSeats} left)
//                     </option>
//                   ))}
//               </select>
//             </div>
//           )}

//           {schedulingMode === 'ROUTE_DISPATCH' && (
//             <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
//               <Input
//                 label="Pickup Location"
//                 placeholder="Airport / Station / Hotel"
//                 value={pickupLocation}
//                 onChangeText={setPickupLocation}
//               />
//               <Input
//                 label="Drop-off Location"
//                 placeholder="Destination address"
//                 value={dropoffLocation}
//                 onChangeText={setDropoffLocation}
//               />
//             </div>
//           )}

//           <Input label="Guests" type="number" min="1" value={guests} onChangeText={setGuests} />

//           {checkIn && (
//             <div
//               className="flex items-center justify-between rounded-xl border px-3 py-2 text-xs"
//               style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
//             >
//               <Typography variant="caption" color="textSecondary">
//                 Live Availability Check
//               </Typography>
//               {checkingAvailability ? (
//                 <Badge variant="neutral" size="sm" label="Checking..." />
//               ) : availabilityData ? (
//                 <Badge
//                   variant={availabilityData.available === false ? 'danger' : 'success'}
//                   size="sm"
//                   label={
//                     availabilityData.available === false
//                       ? 'Limited / Unavailable'
//                       : typeof availabilityData.availableUnits === 'number'
//                         ? `${availabilityData.availableUnits} units available`
//                         : 'Available'
//                   }
//                 />
//               ) : (
//                 <Badge variant="neutral" size="sm" label="On request" />
//               )}
//             </div>
//           )}

//           {/* Inventory Hold Bar */}
//           {selectedService?.id && (
//             <div
//               className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3"
//               style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
//             >
//               <div>
//                 <Typography variant="caption" weight="semibold" color="textPrimary">
//                   {activeHold
//                     ? `Inventory Hold Active (${Math.floor(holdSecondsLeft / 60)}m ${holdSecondsLeft % 60}s left)`
//                     : 'Optional 10-Min Rate Hold'}
//                 </Typography>
//                 <Typography variant="caption" color="textSecondary">
//                   Locks selected dates & capacity while submitting
//                 </Typography>
//               </div>
//               {activeHold ? (
//                 <Button
//                   type="button"
//                   size="sm"
//                   variant="outline"
//                   isLoading={releaseHold.isPending}
//                   onClick={handleReleaseHold}
//                 >
//                   Release Hold
//                 </Button>
//               ) : (
//                 <Button
//                   type="button"
//                   size="sm"
//                   variant="secondary"
//                   isLoading={createHold.isPending}
//                   onClick={handleLockHold}
//                 >
//                   Lock Slot
//                 </Button>
//               )}
//             </div>
//           )}

//           {/* Price Details Accordion */}
//           {unitPriceMinor > 0 && (
//             <div
//               className="rounded-xl border p-3 space-y-2"
//               style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
//             >
//               <button
//                 type="button"
//                 onClick={() => setPriceDetailsOpen((v) => !v)}
//                 className="flex w-full items-center justify-between text-xs font-semibold text-text-primary"
//               >
//                 <span>
//                   Estimated Total: {formatCurrency(estimatedTotalMajor, serviceCurrency)}
//                 </span>
//                 <span>{priceDetailsOpen ? 'Hide breakdown' : 'Price details'}</span>
//               </button>
//               {priceDetailsOpen && (
//                 <div className="space-y-1 border-t pt-2 text-xs text-text-secondary tabular-nums" style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}>
//                   <div className="flex justify-between">
//                     <span>Base ({durationDays} unit(s))</span>
//                     <span>{formatCurrency(subtotalMajor, serviceCurrency)}</span>
//                   </div>
//                   <div className="flex justify-between">
//                     <span>Estimated Taxes & Fees (12%)</span>
//                     <span>{formatCurrency(estimatedTaxMajor, serviceCurrency)}</span>
//                   </div>
//                 </div>
//               )}
//             </div>
//           )}

//           {trips.length > 0 && (
//             <div className="space-y-1.5">
//               <label className="block text-xs font-semibold text-text-secondary">
//                 Link to Trip (Optional)
//               </label>
//               <select
//                 value={selectedTripId}
//                 onChange={(e) => setSelectedTripId(e.target.value)}
//                 className="w-full rounded-xl border px-3 py-2 text-sm"
//                 style={{
//                   borderColor: 'var(--token-semantic-colors-border)',
//                   backgroundColor: 'var(--token-semantic-colors-surface)',
//                   color: 'var(--token-semantic-colors-text-primary)',
//                 }}
//               >
//                 <option value="">No trip linked</option>
//                 {trips.map((t) => (
//                   <option key={t._id} value={t._id}>
//                     {t.title}
//                   </option>
//                 ))}
//               </select>
//             </div>
//           )}

//           <Input
//             label="Special Requests / Notes"
//             placeholder="Arrival time, dietary needs, etc."
//             value={bookingNotes}
//             onChangeText={setBookingNotes}
//           />

//           <div className="flex justify-end gap-2">
//             <Button type="button" variant="outline" onClick={() => setBookingModalOpen(false)}>
//               Cancel
//             </Button>
//             <Button type="submit" variant="primary" isLoading={createBooking.isPending}>
//               Send Booking Request
//             </Button>
//           </div>
//         </form>
//       </Modal>

//       {/* Review Modal */}
//       <Modal
//         isOpen={reviewModalOpen}
//         onClose={() => setReviewModalOpen(false)}
//         title="Write a Review"
//       >
//         <form onSubmit={handleSubmitReview} className="space-y-4">
//           <Input
//             label="Rating (1 - 5)"
//             type="number"
//             min="1"
//             max="5"
//             value={reviewRating}
//             onChangeText={setReviewRating}
//           />
//           <Input
//             label="Headline"
//             placeholder="Memorable hospitality!"
//             value={reviewTitle}
//             onChangeText={setReviewTitle}
//           />
//           <Input
//             label="Comment"
//             placeholder="Share what stood out during your visit..."
//             value={reviewComment}
//             onChangeText={setReviewComment}
//           />
//           <div className="flex justify-end gap-2">
//             <Button type="button" variant="outline" onClick={() => setReviewModalOpen(false)}>
//               Cancel
//             </Button>
//             <Button type="submit" variant="primary" isLoading={createReview.isPending}>
//               Publish Review
//             </Button>
//           </div>
//         </form>
//       </Modal>

//       {/* Report Modal */}
//       <Modal
//         isOpen={reportModalOpen}
//         onClose={() => setReportModalOpen(false)}
//         title="Report Listing"
//       >
//         <form onSubmit={handleSubmitReport} className="space-y-4">
//           <Input
//             label="Reason"
//             value={reportReason}
//             onChangeText={setReportReason}
//           />
//           <Input
//             label="Details (Optional)"
//             placeholder="Describe what needs review..."
//             value={reportDetails}
//             onChangeText={setReportDetails}
//           />
//           <div className="flex justify-end gap-2">
//             <Button type="button" variant="outline" onClick={() => setReportModalOpen(false)}>
//               Cancel
//             </Button>
//             <Button type="submit" variant="danger" isLoading={reportBusiness.isPending}>
//               Submit Report
//             </Button>
//           </div>
//         </form>
//       </Modal>

//       {/* Report Review Modal */}
//       <Modal
//         isOpen={Boolean(reportReviewTargetId)}
//         onClose={() => setReportReviewTargetId(null)}
//         title="Report Review"
//       >
//         <form
//           onSubmit={(e) => {
//             e.preventDefault();
//             if (!reportReviewTargetId) return;
//             reportReviewMutation.mutate(
//               {
//                 reviewId: reportReviewTargetId,
//                 reason: reportReviewReason.trim() || 'Inappropriate content',
//               },
//               {
//                 onSuccess: () => {
//                   setReportReviewTargetId(null);
//                   showToast.success('Reported', 'Review flagged for moderation.');
//                 },
//                 onError: (err) => showToast.fromError(err, 'Report Failed'),
//               },
//             );
//           }}
//           className="space-y-4"
//         >
//           <Input
//             label="Reason"
//             value={reportReviewReason}
//             onChangeText={setReportReviewReason}
//             required
//           />
//           <div className="flex justify-end gap-2">
//             <Button
//               type="button"
//               variant="outline"
//               onClick={() => setReportReviewTargetId(null)}
//             >
//               Cancel
//             </Button>
//             <Button
//               type="submit"
//               variant="danger"
//               isLoading={reportReviewMutation.isPending}
//             >
//               Flag Review
//             </Button>
//           </div>
//         </form>
//       </Modal>
//     </div>
//   );
// }
