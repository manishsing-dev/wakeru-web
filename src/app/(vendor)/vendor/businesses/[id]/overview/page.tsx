'use client';

import React, { useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  useBusinessFreshness,
  useBusinessMasterItems,
  useBusinessVerification,
  useMasterAmenities,
  useUpdateBusinessMasterItems,
  useVendorCompleteness,
  useVendorOverview,
  useVendorSetupChecklist,
} from '@/hooks/useLocal';
import { SetupChecklistCard } from '@/features/vendor/SetupChecklistCard';
import {
  lifecycleToneToBadgeVariant,
  resolveUnifiedBusinessLifecycle,
} from '@/features/vendor/statusModel';
import { showToast } from '@/stores/toast.store';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Card, CardHeader, CardTitle, CardContent } from '@/design-system/components/Card';
import { PageHeader } from '@/design-system/components/CompactShellPrimitives';
import { Button } from '@/design-system/components/Button';
import { Badge } from '@/design-system/components/Badge';
import { BusinessNavTabs } from '@/features/vendor/BusinessNavTabs';

interface BusinessOverviewData {
  verificationStatus?: string;
  hasServices?: boolean;
  hasMedia?: boolean;
  hasContact?: boolean;
  hasCoords?: boolean;
  bookingCount?: number;
  reservationCount?: number;
  leadCount?: number;
  rating?: number;
  completenessScore?: number;
  counts?: {
    services?: number;
    media?: number;
    offers?: number;
    reviews?: number;
    leads?: number;
    bookingRequests?: number;
    campaigns?: number;
  };
  metrics?: {
    bookings?: number;
    reservations?: number;
    leads?: number;
  };
}

interface CompletenessData {
  score?: number;
  completenessScore?: number;
  missingFields?: string[];
}

export default function OverviewPage() {
  const params = useParams();
  const id = params.id as string;
  const router = useRouter();

  const { data: overviewRaw, isLoading } = useVendorOverview(id);
  const { data: completenessRaw } = useVendorCompleteness(id);
  const { data: verification } = useBusinessVerification(id);
  const { data: setupChecklist } = useVendorSetupChecklist(id);
  const { data: freshness } = useBusinessFreshness(id);
  const selection = useBusinessMasterItems(id);
  const businessMasterItems = selection.data;
  const { data: masterAmenities = [] } = useMasterAmenities();
  const updateMasterItemsMutation = useUpdateBusinessMasterItems();

  const [draft, setDraft] = useState<{ business: string; ids: string[] } | null>(null);
  const editable = selection.isSuccess && !selection.isFetching &&
    !selection.isPlaceholderData && !updateMasterItemsMutation.isPending;
  const savedMasterIds = useMemo(
    () => businessMasterItems?.map((item) => item.id) ?? [],
    [businessMasterItems],
  );
  const selectedMasterIds = draft?.business === id ? draft.ids : savedMasterIds;
  const canSave = editable && (selectedMasterIds.length !== savedMasterIds.length ||
    selectedMasterIds.some(itemId => !savedMasterIds.includes(itemId)));

  const toggleMasterItem = (itemId: string) => {
    if (!editable) return;
    setDraft((prev) => {
      const current = prev?.business === id ? prev.ids : savedMasterIds;
      const ids = current.includes(itemId)
        ? current.filter((x) => x !== itemId)
        : [...current, itemId];
      return { business: id, ids };
    });
  };

  const handleSaveMasterItems = async () => {
    if (!canSave) return;
    try {
      await updateMasterItemsMutation.mutateAsync({
        businessId: id,
        masterItemIds: selectedMasterIds,
      });
      setDraft(null);
      showToast.success('Amenities Saved', 'Business amenities and tags updated.');
    } catch (err: unknown) {
      showToast.error(
        'Save Failed',
        err instanceof Error ? err.message : 'Unable to save business amenities.',
      );
    }
  };

  const overview = (overviewRaw || {}) as BusinessOverviewData;
  const completeness = (completenessRaw || {}) as CompletenessData;

  if (isLoading && !overviewRaw) {
    return <div className="p-8 text-center text-secondary">Loading business overview...</div>;
  }

  const score =
    completeness.score ??
    completeness.completenessScore ??
    overview.completenessScore ??
    0;
  const verifStatus = String(
    (verification as { status?: string; verificationStatus?: string } | null)
      ?.verificationStatus ||
      (verification as { status?: string } | null)?.status ||
      overview.verificationStatus ||
      'PENDING',
  );
  const rejectionReason =
    (verification as { rejectionReason?: string | null } | null)?.rejectionReason ||
    (overview as { rejectionReason?: string | null }).rejectionReason ||
    null;
  const unifiedLifecycle = resolveUnifiedBusinessLifecycle({
    status: (overview as { status?: string | null }).status,
    kycState:
      (verification as { kycState?: string | null } | null)?.kycState ??
      (overview as { kycState?: string | null }).kycState,
    verificationStatus: verifStatus,
    isOpen: (overview as { isOpen?: boolean | null }).isOpen,
    rejectionReason,
  });
  const isVerified = unifiedLifecycle.isLiveOrApproved;
  const isUnderReview =
    unifiedLifecycle.stage === 'under_review' || unifiedLifecycle.stage === 'submitted';
  const isRejected = unifiedLifecycle.stage === 'changes_requested';
  const isSuspended = unifiedLifecycle.stage === 'suspended';
  const servicesCount = overview.counts?.services ?? 0;
  const mediaCount = overview.counts?.media ?? 0;
  const bookingCount =
    overview.bookingCount ??
    overview.counts?.bookingRequests ??
    overview.metrics?.bookings ??
    0;
  const leadsCount =
    overview.leadCount ?? overview.counts?.leads ?? overview.metrics?.leads ?? 0;
  const reviewsCount = overview.counts?.reviews ?? 0;
  const offersCount = overview.counts?.offers ?? 0;

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <PageHeader
        pattern
        eyebrow="Business Workspace"
        title="Business Overview"
        subtitle="Profile completeness, freshness checks, amenities, and quick operational links."
        backLabel="Businesses"
        onBack={() => router.push('/vendor')}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => router.push(`/vendor/businesses/${id}/preview`)}
              leftIcon={<AppIcon name="eye" size={14} />}
            >
              Preview Listing
            </Button>
            {isVerified ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => window.open(`/discover/business/${id}`, '_blank')}
                leftIcon={<AppIcon name="external-link" size={14} />}
              >
                View Public Page
              </Button>
            ) : null}
          </div>
        }
      />

      <BusinessNavTabs businessId={id} activeTab="overview" />

      {setupChecklist ? <SetupChecklistCard checklist={setupChecklist} compact /> : null}

      <div
        className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${
          isVerified
            ? 'bg-feedback-success border-feedback-success text-primary'
            : isRejected || isSuspended
              ? 'bg-feedback-error border-feedback-error text-primary'
              : 'bg-feedback-warning border-feedback-warning text-primary'
        }`}
      >
        <div className="flex items-center gap-3">
          <div>
            <h3 className="font-bold text-sm">
              {isVerified
                ? 'Verified Local Partner'
                : isUnderReview
                  ? 'Verification Under Review'
                  : isRejected
                    ? 'Action Needed — Verification Rejected'
                    : isSuspended
                      ? 'Listing Paused / Suspended'
                      : 'Verification Not Submitted'}
            </h3>
            <p className="text-xs text-secondary">
              {isVerified
                ? 'Your business is officially verified and actively prioritized in traveler trip search and concierge alerts.'
                : isUnderReview
                  ? 'Our operations team reviews submissions within 24 hours. Keep your services and photos up to date!'
                  : isRejected
                    ? rejectionReason || 'Update flagged KYC documents and resubmit for verification.'
                    : isSuspended
                      ? rejectionReason || 'Contact Partner Support or renew expired compliance documents.'
                      : 'Upload mandatory KYC documents so our verification team can approve your listing.'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {!isVerified ? (
            <Button
              size="sm"
              variant={isRejected ? 'danger' : 'primary'}
              onClick={() => router.push(`/vendor/businesses/${id}/verification`)}
            >
              {isRejected ? 'Fix & Resubmit KYC' : isUnderReview ? 'View KYC Status' : 'Upload KYC Documents'}
            </Button>
          ) : null}
          <Badge variant={lifecycleToneToBadgeVariant(unifiedLifecycle.tone)}>
            {unifiedLifecycle.label}
          </Badge>
        </div>
      </div>

      {freshness && (
        <Card pattern="section" patternDensity="subtle" className="p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-primary">Listing Freshness</h3>
            <p className="text-xs text-secondary">
              {freshness.needsUpdate
                ? 'Update pricing or availability to keep traveler search ranking high.'
                : 'Pricing, availability, and verification checks are all up to date.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge variant={freshness.priceFresh ? 'success' : 'warning'} size="sm">
              {freshness.priceFresh ? 'Prices Fresh' : 'Prices Stale'}
            </Badge>
            <Badge variant={freshness.availabilityFresh ? 'success' : 'warning'} size="sm">
              {freshness.availabilityFresh ? 'Availability Fresh' : 'Availability Stale'}
            </Badge>
            <Badge variant={freshness.verificationFresh ? 'success' : 'neutral'} size="sm">
              {freshness.verificationFresh ? 'KYC Current' : 'KYC Pending'}
            </Badge>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card pattern="card" patternDensity="subtle" className="md:col-span-1">
          <CardHeader>
            <CardTitle>Profile Strength</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-baseline justify-between">
              <span className="text-3xl font-black text-accent">{score}%</span>
              <span className="text-xs text-secondary">{score >= 80 ? 'Ready for Bookings' : 'Needs Polish'}</span>
            </div>

            <div className="w-full bg-surface-muted h-2.5 rounded-full overflow-hidden">
              <div
                className="bg-primary h-2.5 rounded-full transition-all duration-500"
                style={{ width: `${Math.min(100, Math.max(0, score))}%` }}
              />
            </div>

            <div className="space-y-2 text-xs pt-2">
              <div className="flex items-center gap-2">
                <span>{overview.hasServices || servicesCount > 0 ? '✓' : '○'}</span>
                <span>Services Catalogue Added ({servicesCount})</span>
              </div>
              <div className="flex items-center gap-2">
                <span>{overview.hasMedia || mediaCount > 0 ? '✓' : '○'}</span>
                <span>Cover &amp; Gallery Photos ({mediaCount})</span>
              </div>
              <div className="flex items-center gap-2">
                <span>{offersCount > 0 || overview.hasContact ? '✓' : '○'}</span>
                <span>Offers &amp; Contact Ready ({offersCount})</span>
              </div>
              {Array.isArray(completeness.missingFields) &&
                completeness.missingFields.length > 0 && (
                  <p className="text-xs text-warning pt-1">
                    Missing: {completeness.missingFields.join(', ')}
                  </p>
                )}
            </div>
          </CardContent>
        </Card>

        <div className="md:col-span-2 grid grid-cols-2 gap-4">
          <Card>
            <CardContent className="p-6">
              <span className="text-sm font-medium text-secondary">Booking Requests</span>
              <p className="text-2xl font-bold mt-1 text-primary">
                {bookingCount}
              </p>
              <button
                type="button"
                onClick={() => router.push(`/vendor/businesses/${id}/bookings`)}
                className="text-xs text-accent hover:underline mt-2 inline-block font-medium"
              >
                Manage bookings &rarr;
              </button>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6">
              <span className="text-sm font-medium text-secondary">Active Reservations</span>
              <p className="text-2xl font-bold mt-1 text-primary">
                {overview.reservationCount ?? overview.metrics?.reservations ?? 0}
              </p>
              <button
                type="button"
                onClick={() => router.push(`/vendor/businesses/${id}/reservations`)}
                className="text-xs text-accent hover:underline mt-2 inline-block font-medium"
              >
                View check-in passes &rarr;
              </button>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6">
              <span className="text-sm font-medium text-secondary">Traveler Inquiries</span>
              <p className="text-2xl font-bold mt-1 text-primary">
                {leadsCount}
              </p>
              <button
                type="button"
                onClick={() => router.push(`/vendor/businesses/${id}/leads`)}
                className="text-xs text-accent hover:underline mt-2 inline-block font-medium"
              >
                View direct leads &rarr;
              </button>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6">
              <span className="text-sm font-medium text-secondary">Reviews &amp; Rating</span>
              <p className="text-2xl font-bold mt-1 text-primary">
                {overview.rating ? `${overview.rating.toFixed(1)} ★` : `${reviewsCount} reviews`}
              </p>
              <button
                type="button"
                onClick={() => router.push(`/vendor/businesses/${id}/reviews`)}
                className="text-xs text-accent hover:underline mt-2 inline-block font-medium"
              >
                View traveler reviews &rarr;
              </button>
            </CardContent>
          </Card>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Catalogue &amp; Business Actions</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          <Button variant="primary" onClick={() => router.push(`/vendor/businesses/${id}/services`)}>
            + Add Service or Room
          </Button>
          <Button variant="secondary" onClick={() => router.push(`/vendor/businesses/${id}/media`)}>
            Upload Venue Photos
          </Button>
          <Button variant="secondary" onClick={() => router.push(`/vendor/businesses/${id}/offers`)}>
            Create Discount Offer
          </Button>
          <Button variant="secondary" onClick={() => router.push(`/vendor/businesses/${id}/campaigns`)}>
            Launch Boost Campaign
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Amenities &amp; Tags{selection.isSuccess ? ` (${selectedMasterIds.length})` : ''}</CardTitle>
          <Button
            size="sm"
            variant="primary"
            disabled={!canSave}
            onClick={() => void handleSaveMasterItems()}
          >
            {updateMasterItemsMutation.isPending ? 'Saving...' : 'Save Amenities'}
          </Button>
        </CardHeader>
        <CardContent>
          {selection.isError ? (
            <div role="alert">
              <p>Saved amenities could not be loaded. Editing is disabled.</p>
              <Button disabled={selection.isFetching} onClick={() => void selection.refetch()}>Retry amenities</Button>
            </div>
          ) : !businessMasterItems ? (
            <p role="status">Loading saved amenities…</p>
          ) : masterAmenities.length === 0 && businessMasterItems.length === 0 ? (
            <p className="text-xs text-secondary">
              No catalog amenities available for this category yet.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {(masterAmenities.length > 0 ? masterAmenities : businessMasterItems).map((item) => {
                const active = selectedMasterIds.includes(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => toggleMasterItem(item.id)}
                    disabled={!editable}
                    aria-pressed={active}
                    className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                      active
                        ? 'border-accent bg-interaction-primary-soft text-primary'
                        : 'border-default text-secondary hover:text-primary'
                    }`}
                  >
                    {active ? '✓ ' : '+ '}
                    {item.name}
                  </button>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
