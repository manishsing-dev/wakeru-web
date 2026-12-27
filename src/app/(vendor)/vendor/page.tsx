'use client';

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/features/auth/AuthContext';
import { usePlatformFlags } from '@/hooks/usePlatformFlags';
import { localVendorApi } from '@/api/vendor';
import { queryKeys } from '@/hooks/queryKeys';
import { useDebouncedValue } from '@/hooks/useDebounce';
import {
  useVendorBookingRequestsPaged,
  useRegisterVendor,
  useUpdateBookingRequestStatus,
  useVendorBusinessesSummary,
  useVendorDashboardSummary,
  useVendorOrganization,
  useVendorSession,
  useVendorSetupChecklist,
  useVendorWallet,
} from '@/hooks/useLocal';
import { SetupChecklistCard } from '@/features/vendor/SetupChecklistCard';
import {
  lifecycleToneToBadgeVariant,
  resolveUnifiedBusinessLifecycle,
} from '@/features/vendor/statusModel';
import { dashboardRecordedWallet } from '@/lib/payoutReviewProof';
import { bookingQuoteExponent } from '@/lib/bookingCheckoutReview';
import { confirmsVendorBookingAction, reviewVendorBookingAction } from '@/lib/vendorBookingReview';
import { getActiveQueryScope } from '@/lib/queryScope';
import type { VendorFinanceScope } from '@/lib/vendorFinanceScope';
import { formatDateRange, formatMinorCurrency } from '@/lib/formatters';
import { showToast } from '@/stores/toast.store';
import type { BookingRequest, Business } from '@/types/local.types';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import {
  ChipFilterStrip,
  FilterBar,
  PageHeader,
  ResponsiveDataView,
  type ResponsiveColumn,
} from '@/design-system/components/CompactShellPrimitives';
import { Skeleton } from '@/design-system/components/Feedback';
import { GlassCard } from '@/design-system/components/GlassCard';
import { Input } from '@/design-system/components/Input';
import { KpiStrip, type KpiStripItem } from '@/design-system/components/StatCard';
import { Typography } from '@/design-system/components/Typography';

type BizFilter = 'ALL' | 'VERIFIED' | 'PENDING';
type BizSort = 'RECENT' | 'NAME' | 'LOCATION';

function previewAmount(booking:BookingRequest):string{
  return typeof booking.priceSnapshotMinor==='number'&&Number.isSafeInteger(booking.priceSnapshotMinor)&&booking.priceSnapshotMinor>=0&&bookingQuoteExponent(booking.currency)!==null
    ? formatMinorCurrency(booking.priceSnapshotMinor,booking.currency)
    : 'Amount unavailable';
}

function readableStatus(status: string) {
  return status.toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export default function VendorDashboardPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const searchFromUrl = searchParams.get('search') ?? '';
  const queryClient = useQueryClient();
  const { hasVendorAccount: authHasVendor, user, refreshUser } = useAuth();
  const { vendorRegistrationEnabled: globalVendorRegEnabled } = usePlatformFlags();
  const [filter, setFilter] = useState<BizFilter>('ALL');
  const [businessSearch, setBusinessSearch] = useState(searchFromUrl);
  const [businessSort, setBusinessSort] = useState<BizSort>('RECENT');
  const [page, setPage] = useState(1);
  const [processingRequestId, setProcessingRequestId] = useState<string | null>(null);
  const dashboardMounted=useRef(false),bookingActionController=useRef<AbortController|null>(null),bookingActionReceipts=useRef(new Map<string,string>());
  useLayoutEffect(()=>{const receipts=bookingActionReceipts.current;dashboardMounted.current=true;return ()=>{dashboardMounted.current=false;bookingActionController.current?.abort();receipts.clear();};},[]);
  const [showRegisterForm, setShowRegisterForm] = useState(false);
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regPhone, setRegPhone] = useState('');

  const debouncedSearch = useDebouncedValue(businessSearch.trim(), 300);

  useEffect(() => {
    const handleVendorSearch = (event: Event) => {
      if (!(event instanceof CustomEvent) || typeof event.detail !== 'string') return;
      setBusinessSearch(event.detail);
      setPage(1);
    };
    window.addEventListener('vendor-search', handleVendorSearch);
    return () => window.removeEventListener('vendor-search', handleVendorSearch);
  }, []);

  const { data: sessionData, isLoading: sessionLoading, refetch: refetchSession } = useVendorSession();
  const hasVendor = Boolean(
    authHasVendor || (sessionData?.hasVendorAccount && sessionData?.vendor),
  );

  const summaryQuery=useVendorDashboardSummary(hasVendor),dashSummary=summaryQuery.data;
  const dashboardScope=summaryQuery.financeScope;
  // The backend's explicit primary legacy-recorded classification is role
  // evidence only, never proof of earnings. Restricted delegated scopes
  // must not fetch the vendor-wide preview until target-booking read exists.
  const primaryPreviewScope=dashSummary?.financialSummaryAccess==='legacy_recorded_reservation_prices_unverified'?dashboardScope:null;
  const latestDashboardContext=useRef<{scope:VendorFinanceScope|null;primary:boolean}>({scope:dashboardScope,primary:Boolean(primaryPreviewScope)});
  useLayoutEffect(()=>{latestDashboardContext.current={scope:dashboardScope,primary:Boolean(primaryPreviewScope)};},[dashboardScope,primaryPreviewScope]);
  useLayoutEffect(()=>{const receipts=bookingActionReceipts.current;return ()=>{bookingActionController.current?.abort();receipts.clear();};},[dashboardScope?.userId,dashboardScope?.region,dashboardScope?.vendorId]);
  const {
    data: bizPage,
    isLoading: bizLoading,
    error: bizError,
    refetch: refetchBusinesses,
  } = useVendorBusinessesSummary(
    {
      page,
      limit: 20,
      search: debouncedSearch || undefined,
      verified: filter === 'VERIFIED' ? true : filter === 'PENDING' ? false : undefined,
      sort:
        businessSort === 'NAME'
          ? 'name'
          : businessSort === 'LOCATION'
            ? 'location'
            : 'recent',
    },
    hasVendor,
  );
  const { data: org } = useVendorOrganization();
  const {data:wallet,financeScope:walletScope}=useVendorWallet();
  const incomingQuery=useVendorBookingRequestsPaged({
    statusGroup:'new',limit:5,page:1,enabled:hasVendor&&Boolean(primaryPreviewScope),scope:primaryPreviewScope??undefined,
  });
  const incomingBookings=incomingQuery.data?.items??[];

  const registerVendor = useRegisterVendor();
  const updateStatus = useUpdateBookingRequestStatus(primaryPreviewScope??undefined);

  const businesses = useMemo(() => bizPage?.items ?? [], [bizPage?.items]);
  const sortedBusinesses = businesses;
  const draft = businesses.find(b => b.status?.toLowerCase() === 'draft');
  const primaryIncompleteBusiness = useMemo(
    () =>
      businesses.find(
        (b) => !resolveUnifiedBusinessLifecycle(b).isLiveOrApproved,
      ) ?? businesses[0],
    [businesses],
  );
  const { data: primaryChecklist } = useVendorSetupChecklist(
    hasVendor ? primaryIncompleteBusiness?.id : undefined,
  );
  const pagination = bizPage?.pagination;

  const totalCount=dashSummary?.businessesCount??null;
  const verifiedCount=dashSummary?.verifiedCount??null;
  const attentionCount=dashSummary?.underReviewCount??null;
  const newRequestCount=dashSummary?.pendingRequestsTotal??null;

  const verifiedWallet=dashboardRecordedWallet(wallet,walletScope?.vendorId,walletScope?.region);
  const walletValue=verifiedWallet?.wallet?formatMinorCurrency(verifiedWallet.wallet.minor,verifiedWallet.wallet.currency):'Unavailable';
  const escrowValue=verifiedWallet?.escrow?formatMinorCurrency(verifiedWallet.escrow.minor,verifiedWallet.escrow.currency):'Unavailable';

  const prefetchBusiness = (businessId: string) => {
    void queryClient.prefetchQuery({
      queryKey: [...queryKeys.local.vendorBusiness(businessId), 'summary'],
      queryFn: () => localVendorApi.getBusinessById(businessId, { view: 'summary' }).then((r) => r.data ?? null),
      staleTime: 30 * 1000,
    });
  };

  if (sessionLoading || (hasVendor && bizLoading && businesses.length === 0)) {
    return (
      <div className="mx-auto max-w-7xl space-y-3">
        <Skeleton height={44} />
        <Skeleton height={88} />
        <Skeleton height={240} />
      </div>
    );
  }

  if (!hasVendor) {
    const canSelfOnboard =
      globalVendorRegEnabled && sessionData?.vendorRegistrationEnabled !== false;
    const roleStr = String(user?.role || '').toLowerCase();
    const isAdminUser =
      roleStr === 'admin' ||
      roleStr === 'superadmin' ||
      (Array.isArray(user?.roles) &&
        user.roles.some((r) => {
          const n = String(r).toLowerCase();
          return n === 'admin' || n === 'superadmin';
        }));

    if (!canSelfOnboard && !isAdminUser) {
      return (
        <div className="mx-auto max-w-2xl">
          <GlassCard variant="prominent" padding="lg" pattern="hero" patternDensity="subtle">
            <div className="space-y-4 text-center">
              <AppIcon
                name="shield-alert"
                size={40}
                color="var(--token-semantic-colors-status-warning-text)"
              />
              <Typography variant="h1" weight="bold" color="textPrimary">
                Vendor Registration Paused
              </Typography>
              <Typography variant="body" color="textSecondary">
                New partner registrations are currently closed by the platform administrator.
                Please contact support or check back later.
              </Typography>
              <div className="flex justify-center">
                <Button variant="outline" onClick={() => router.push('/dashboard')}>
                  Return to Dashboard
                </Button>
              </div>
            </div>
          </GlassCard>
        </div>
      );
    }

    return (
      <div className="mx-auto max-w-2xl">
        <GlassCard variant="prominent" padding="lg" pattern="hero" patternDensity="subtle">
          <div className="space-y-4 text-center">
            <AppIcon
              name="briefcase"
              size={40}
              color="var(--token-semantic-colors-interaction-primary-default)"
            />
            <Typography variant="h1" weight="bold" color="textPrimary">
              Launch Your Partner Portal
            </Typography>
            <Typography variant="body" color="textSecondary">
              List stays, restaurants, transport fleets, or guided experiences and accept bookings
              directly from Wakeru itineraries.
            </Typography>
            <div className="flex flex-wrap justify-center gap-2">
              <Button
                variant="primary"
                onClick={() => router.push('/vendor/onboarding')}
              >
                Create your first listing
              </Button>
            </div>
            <div>
              <Button
                variant="ghost"
                onClick={() => setShowRegisterForm((v) => !v)}
              >
                {showRegisterForm ? 'Hide account options' : 'Account options · Separate partner login'}
              </Button>
            </div>
            {showRegisterForm && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!regEmail.trim() || regPassword.length < 8) {
                    showToast.warning('Check Fields', 'Enter a valid email and password (min 8 chars).');
                    return;
                  }
                  registerVendor.mutate(
                    {
                      email: regEmail.trim(),
                      password: regPassword,
                      phone: regPhone.trim() || undefined,
                    },
                    {
                      onSuccess: () => {
                        showToast.success(
                          'Registered',
                          'Request your verification code in Partner Account.',
                        );
                        setShowRegisterForm(false);
                        void refreshUser();
                        void refetchSession();
                        router.push('/vendor/onboarding?step=2');
                      },
                      onError: (err) => showToast.fromError(err, 'Registration Failed'),
                    },
                  );
                }}
                className="space-y-3 border-t pt-4 text-left"
                style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
              >
                <Input
                  label="Partner Email *"
                  type="email"
                  value={regEmail}
                  onChangeText={setRegEmail}
                  required
                />
                <Input
                  label="Password (min 8 chars) *"
                  type="password"
                  value={regPassword}
                  onChangeText={setRegPassword}
                  required
                />
                <Input
                  label="Contact Phone (Optional)"
                  value={regPhone}
                  onChangeText={setRegPhone}
                  placeholder="+91 9876543210"
                />
                <div className="flex justify-end">
                  <Button
                    type="submit"
                    variant="primary"
                    isLoading={registerVendor.isPending}
                  >
                    Create Partner Account
                  </Button>
                </div>
              </form>
            )}
          </div>
        </GlassCard>
      </div>
    );
  }

  const handleBookingAction = async(requestId:string,status:'ACCEPTED'|'DECLINED')=>{
    const scope=primaryPreviewScope,seen=incomingBookings.find(row=>row.id===requestId);
    if(!scope||!seen||incomingQuery.isError||incomingQuery.isFetching||bookingActionController.current)return;
    const controller=new AbortController();
    bookingActionController.current=controller;setProcessingRequestId(requestId);
    const current=()=>{const active=getActiveQueryScope(),latest=latestDashboardContext.current.scope;
      return dashboardMounted.current&&!controller.signal.aborted&&active.userId===scope.userId&&active.region===scope.region&&latest?.userId===scope.userId&&latest.region===scope.region&&latest.vendorId===scope.vendorId;};
    const reviewRequired=(message:string)=>{
      if(current()){
        showToast.warning('Review current booking',message);
        router.push('/vendor/bookings');
      }
    };
    const options={signal:controller.signal,regionCode:scope.region};
    try{
      if(!current()||!latestDashboardContext.current.primary)return;
      const fresh=await localVendorApi.getBookingRequestDetail(requestId,options);
      if(!current()||!latestDashboardContext.current.primary)return;
      const review=reviewVendorBookingAction(seen,fresh,scope,requestId,status);
      if(!review){reviewRequired('The current booking changed or is unavailable. No action submitted.');return;}
      const fingerprint=JSON.stringify([scope.userId,scope.region,scope.vendorId,review.bookingId,review.businessId,review.serviceId,review.updatedAt,status]);
      if(!bookingActionReceipts.current.has(fingerprint))bookingActionReceipts.current.set(fingerprint,crypto.randomUUID());
      // Scope-specific mutation uses a reviewed UUID, no automatic resend.
      const ack=await updateStatus.mutateAsync({requestId,status,idempotencyKey:bookingActionReceipts.current.get(fingerprint)!,reviewedScope:scope});
      if(!current())return;
      const expected=status==='ACCEPTED'?'accepted':'declined';
      const readback=await localVendorApi.getBookingRequestDetail(requestId,options);
      if(!current())return;
      if(!confirmsVendorBookingAction(ack,review,expected)||!confirmsVendorBookingAction(readback,review,expected,scope)){
        reviewRequired('The current outcome could not be confirmed. Review the booking before another action.');return;
      }
      bookingActionReceipts.current.delete(fingerprint);
      showToast.success(status==='ACCEPTED'?'Approved':'Declined',`Booking request ${expected}.`);
    }catch(error){
      if(current()){
        showToast.fromError(error,'Review current booking before retrying');
        router.push('/vendor/bookings');
      }
    }finally{
      if(bookingActionController.current===controller){
        bookingActionController.current=null;
        if(dashboardMounted.current)setProcessingRequestId(null);
      }
    }
  };

  const kpiItems: KpiStripItem[] = [
    {
      label: 'Listings',
      value: totalCount===null?'Unavailable':String(totalCount),
      detail: verifiedCount===null?'Verified count unavailable':`${verifiedCount} verified`,
      statusLabel: totalCount===null?'Unavailable':totalCount>0?'Active':'Set up',
      statusTone: totalCount===null?'neutral':totalCount>0?'success':'warning',
      icon: <AppIcon name="briefcase" size={15} />,
    },
    {
      label: 'New requests',
      value: newRequestCount===null?'Unavailable':String(newRequestCount),
      detail: newRequestCount===null?'Request count needs verification':'Awaiting response',
      statusLabel: newRequestCount===null?'Unavailable':newRequestCount>0?'Action needed':'Up to date',
      statusTone: newRequestCount===null?'neutral':newRequestCount>0?'warning':'success',
      icon: <AppIcon name="calendar" size={15} />,
    },
    {
      label: 'Recorded wallet',
      value: walletValue,
      detail: 'Provider withdrawals require review',
      statusLabel: walletValue==='Unavailable'?'Unavailable':'Recorded only',
      statusTone: 'neutral',
      icon: <AppIcon name="wallet" size={15} />,
    },
    {
      label: 'Recorded escrow',
      value: escrowValue,
      detail: 'Provider release not verified',
      statusLabel: escrowValue==='Unavailable'?'Unavailable':'Recorded only',
      statusTone: 'neutral',
      icon: <AppIcon name="shield" size={15} />,
    },
  ];

  const requestColumns: ResponsiveColumn<BookingRequest>[] = [
    {
      key: 'traveler',
      header: 'Traveler',
      renderCell: (req) => (
        <div>
          <p className="font-semibold" style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
            {req.travelerName || 'Traveler'}
          </p>
          <p style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}>
            Ref #{req.bookingReference || req.id.slice(-6)}
          </p>
        </div>
      ),
    },
    {
      key: 'listing',
      header: 'Listing',
      renderCell: (req) => (
        <div className="max-w-48">
          <p className="truncate font-medium" style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
            {req.businessName || req.business?.businessName || req.business?.name || 'Listing'}
          </p>
          <p style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}>
            {req.guestCount ?? 1} guests
          </p>
        </div>
      ),
    },
    {
      key: 'dates',
      header: 'Dates',
      hideBelowLg: true,
      renderCell: (req) => (
        <span className="whitespace-nowrap">
          {formatDateRange(req.checkInDate || req.bookingDate, req.checkOutDate)}
        </span>
      ),
    },
    {
      key: 'total',
      header: 'Total',
      align: 'right',
      renderCell: (req) => (
        <span
          className="whitespace-nowrap font-semibold"
          style={{ fontVariantNumeric: 'var(--token-domain-typography-currency-variant)' }}
        >
          {previewAmount(req)}
        </span>
      ),
    },
    {
      key: 'response',
      header: 'Action',
      align: 'right',
      renderCell: (req) => (
        <div className="flex justify-end gap-1.5">
          <Button
            variant="ghost"
            size="sm"
            disabled={Boolean(processingRequestId)}
            isLoading={processingRequestId === req.id}
            onClick={() => handleBookingAction(req.id, 'DECLINED')}
          >
            Decline
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={Boolean(processingRequestId)}
            isLoading={processingRequestId === req.id}
            onClick={() => handleBookingAction(req.id, 'ACCEPTED')}
          >
            Approve
          </Button>
        </div>
      ),
    },
  ];

  const businessColumns: ResponsiveColumn<Business>[] = [
    {
      key: 'business',
      header: 'Business',
      renderCell: (business) => (
        <div className="flex min-w-0 max-w-72 items-center gap-3">
          <span
            aria-hidden="true"
            className="vendor-listing-thumbnail"
            style={{
              backgroundImage: business.coverImageUrl || business.logoUrl
                ? `url(${JSON.stringify(business.coverImageUrl || business.logoUrl)})`
                : undefined,
            }}
          >
            {!business.coverImageUrl && !business.logoUrl ? (
              <AppIcon name="store" size={16} />
            ) : null}
          </span>
          <div className="min-w-0">
            <p className="truncate font-semibold" style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
              {business.businessName}
            </p>
            {business.description ? (
              <p className="truncate" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                {business.description}
              </p>
            ) : null}
          </div>
        </div>
      ),
    },
    {
      key: 'location',
      header: 'Location',
      renderCell: (business) => (
        <span className="whitespace-nowrap" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
          {[business.city, business.country].filter(Boolean).join(', ') || '—'}
        </span>
      ),
    },
    {
      key: 'category',
      header: 'Category',
      hideBelowLg: true,
      renderCell: (business) => (
        <span style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
          {readableStatus(String(business.category || 'Business'))}
        </span>
      ),
    },
    {
      key: 'verification',
      header: 'Lifecycle',
      renderCell: (business) => {
        const life = resolveUnifiedBusinessLifecycle(business);
        return (
          <Badge variant={lifecycleToneToBadgeVariant(life.tone)} size="sm">
            {life.label}
          </Badge>
        );
      },
    },
    {
      key: 'status',
      header: 'Visibility',
      hideBelowLg: true,
      renderCell: (business) => {
        const life = resolveUnifiedBusinessLifecycle(business);
        return (
          <Badge variant={life.isPubliclyVisible ? 'success' : 'neutral'} size="sm">
            {life.isPubliclyVisible ? 'Public' : 'Hidden'}
          </Badge>
        );
      },
    },
    {
      key: 'actions',
      header: 'Manage',
      align: 'right',
      renderCell: (business) => (
        <Button
          variant="outline"
          size="sm"
          onMouseEnter={() => prefetchBusiness(business.id)}
          onFocus={() => prefetchBusiness(business.id)}
          onClick={() => router.push(`/vendor/businesses/${business.id}`)}
        >
          Manage
        </Button>
      ),
    },
  ];

  return (
    <div
      className="mx-auto max-w-7xl flex flex-col"
      style={{ gap: 'var(--token-semantic-spacing-layout-section)' }}
    >
      <section
        className="vendor-workspace-banner relative overflow-hidden border px-4 py-4 sm:px-6 sm:py-5"
        style={{
          borderRadius: 'var(--token-semantic-radii-card)',
          backgroundColor: 'var(--token-semantic-colors-surface-raised)',
          borderColor: 'var(--token-semantic-colors-border-subtle)',
          boxShadow: 'var(--token-semantic-shadows-card)',
        }}
      >
        <PageHeader
          eyebrow="Partner workspace"
          title="Vendor hub"
          patternStyle="architectural-grid"
          patternDensity="minimal"
          subtitle={
            org?.displayName
              ? `${org.displayName} · Manage listings and incoming requests`
              : 'Manage listings and incoming requests.'
          }
          actions={
            <div className="flex flex-wrap items-center gap-2">
              {draft ? (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => router.push(`/vendor/businesses/${draft.id}`)}
                  style={{ borderRadius: 'var(--token-semantic-radii-pill)' }}
                >
                  Continue setup
                </Button>
              ) : null}
              <Button
                variant={draft ? 'outline' : 'primary'}
                size="sm"
                onClick={() => router.push(totalCount === 0 ? '/vendor/onboarding?step=4' : '/vendor/businesses/create')}
                leftIcon={<AppIcon name="plus" size={15} />}
                style={{ borderRadius: 'var(--token-semantic-radii-pill)' }}
              >
                {totalCount === 0 ? 'Create your first listing' : 'Add listing'}
              </Button>
            </div>
          }
        />
      </section>

      <KpiStrip
        items={kpiItems}
        columnsClass="grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
        ariaLabel="Vendor performance summary"
      />

      {primaryChecklist && primaryChecklist.businessId===primaryIncompleteBusiness?.id && !primaryChecklist.lifecycle.isLiveOrApproved ? (
        <SetupChecklistCard checklist={primaryChecklist} compact />
      ) : null}

      {dashSummary?.financialSummaryAccess==='restricted'?<p className="text-xs text-muted">Booking preview unavailable for this current role.</p>:null}
      {primaryPreviewScope&&incomingQuery.isError?<p className="text-xs text-muted">Recent booking requests unavailable. Review the current inbox to retry.</p>:null}
      {incomingBookings.length > 0 ? (
        <section className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2
              className="compact-section-title font-bold"
              style={{ color: 'var(--token-semantic-colors-text-primary)' }}
            >
              Recent booking requests
            </h2>
            <Button variant="ghost" size="sm" onClick={() => router.push('/vendor/bookings')}>
              View all
              <AppIcon name="chevron-right" size={14} />
            </Button>
          </div>
          <ResponsiveDataView
            items={incomingBookings}
            getRowKey={(req) => req.id}
            columns={requestColumns}
            tableAriaLabel="Incoming booking requests"
            emptyState={{
              icon: 'calendar',
              title: 'No incoming requests',
              description: 'New booking requests will appear here.',
            }}
            renderMobileRow={(req) => ({
              title: req.travelerName || 'Traveler',
              subtitle: `${req.businessName || req.business?.businessName || 'Listing'} · ${req.guestCount ?? 1} guests`,
              meta: `${formatDateRange(req.checkInDate || req.bookingDate, req.checkOutDate)} · ${previewAmount(req)}`,
              status: <Badge variant="warning" size="sm">New</Badge>,
              actions: (
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={Boolean(processingRequestId)}
                    onClick={() => handleBookingAction(req.id, 'DECLINED')}
                  >
                    Decline
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={Boolean(processingRequestId)}
                    isLoading={processingRequestId === req.id}
                    onClick={() => handleBookingAction(req.id, 'ACCEPTED')}
                  >
                    Approve
                  </Button>
                </>
              ),
            })}
          />
        </section>
      ) : null}

      <section className="vendor-listings-card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            className="compact-section-title font-bold"
            style={{ color: 'var(--token-semantic-colors-text-primary)' }}
          >
            Your listings
          </h2>
        </div>

        <ChipFilterStrip<BizFilter>
          ariaLabel="Listing verification filter"
          activeKey={filter}
          onChange={(next) => {
            setFilter(next);
            setPage(1);
          }}
          options={[
            { key: 'ALL', label: 'All', count: totalCount??undefined },
            { key: 'VERIFIED', label: 'Verified', count: verifiedCount??undefined },
            { key: 'PENDING', label: 'Needs attention', count: attentionCount??undefined },
          ]}
        />

        <FilterBar
          searchValue={businessSearch}
          onSearchChange={(val) => {
            setBusinessSearch(val);
            setPage(1);
          }}
          searchPlaceholder="Search listings by name, city, category…"
          trailing={
            <label className="vendor-select-control">
              <span>Sort by</span>
              <select
                aria-label="Sort listings"
                value={businessSort}
                onChange={(event) => {
                  setBusinessSort(event.target.value as BizSort);
                  setPage(1);
                }}
              >
                <option value="RECENT">Default order</option>
                <option value="NAME">Name A–Z</option>
                <option value="LOCATION">Location A–Z</option>
              </select>
            </label>
          }
          sheetTitle="Filters"
          onResetFilters={() => {
            setFilter('ALL');
            setPage(1);
          }}
          activeFilterCount={filter === 'ALL' ? 0 : 1}
        >
          <label className="vendor-select-control">
            <span>Listing status</span>
            <select
              aria-label="Filter listings by verification"
              value={filter}
              onChange={(event) => {
                setFilter(event.target.value as BizFilter);
                setPage(1);
              }}
            >
              <option value="ALL">All listings</option>
              <option value="VERIFIED">Verified</option>
              <option value="PENDING">Needs attention</option>
            </select>
          </label>
        </FilterBar>

        <ResponsiveDataView
          items={sortedBusinesses}
          getRowKey={(b) => b.id}
          columns={businessColumns}
          tableAriaLabel="Vendor listings"
          isLoading={bizLoading}
          error={bizError instanceof Error ? bizError.message : null}
          onRetry={() => void refetchBusinesses()}
          onRowClick={(b) => router.push(`/vendor/businesses/${b.id}`)}
          pagination={
            pagination
              ? {
                  page: pagination.page,
                  totalPages: Math.max(1, pagination.totalPages),
                  totalItems: pagination.total,
                  onPageChange: setPage,
                }
              : undefined
          }
          emptyState={{
            icon: 'briefcase',
            title: totalCount === 0 ? 'No listings yet' : 'No matching listings',
            description:
              totalCount === 0
                ? 'Create your first stay, dining venue, or tour business to begin accepting bookings.'
                : 'Try a different search or verification filter.',
          }}
          renderMobileRow={(business) => {
            const life = resolveUnifiedBusinessLifecycle(business);
            return {
              title: business.businessName,
              subtitle: [business.city, business.country].filter(Boolean).join(', ') || readableStatus(String(business.category || 'Business')),
              meta: `${readableStatus(String(business.category || 'Business'))} · ${life.isPubliclyVisible ? 'Public' : 'Hidden'}`,
              status: (
                <Badge variant={lifecycleToneToBadgeVariant(life.tone)} size="sm">
                  {life.label}
                </Badge>
              ),
              actions: (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => router.push(`/vendor/businesses/${business.id}`)}
                >
                  Manage Listing
                </Button>
              ),
            };
          }}
        />
      </section>
    </div>
  );
}
