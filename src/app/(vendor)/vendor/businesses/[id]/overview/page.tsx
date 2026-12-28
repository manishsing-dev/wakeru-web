'use client';

import React, { useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  useMasterAmenities,
  useUpdateBusinessMasterItems,
  useVendorBusinessDetail,
} from '@/hooks/useLocal';
import { useRegionStore } from '@/stores/region.store';
import { getActiveQueryScopeRevision } from '@/lib/queryScope';
import { queryKeys } from '@/hooks/queryKeys';
import { readWorkspaceMetricEnvelope, workspaceCount, workspaceScore, workspaceCompleteness, workspaceFreshness } from '@/lib/vendorWorkspaceProof';
import { previewListingVisibility } from '@/lib/vendorDraftFlow';
import type { MasterItem } from '@/types/local.types';
import { usePreviewRead, previewItems } from '@/features/vendor/usePreviewRead';
import { useVerifiedLaunchChecklist } from '@/features/vendor/useVerifiedLaunchChecklist';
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

export default function OverviewPage() {
  const params = useParams();
  const id = params.id as string;
  const router = useRouter();

  const region = useRegionStore(state => state.regionCode);
  const revision = getActiveQueryScopeRevision();
  const detail = useVendorBusinessDetail(/^[A-Za-z0-9_-]+$/.test(id) ? id : undefined);
  const business = detail.data?.id === id && detail.data.regionCode === region && !detail.isPaused ? detail.data : undefined;
  const enabled = Boolean(business);
  const overviewRead = usePreviewRead<BusinessOverviewData>(id, enabled, `/vendor/businesses/${id}/overview`,
    raw => readWorkspaceMetricEnvelope(raw, id, region) as BusinessOverviewData | null, queryKeys.local.vendorOverview(id));
  const completenessRead = usePreviewRead(id, enabled, `/vendor/businesses/${id}/completeness`,
    raw => workspaceCompleteness(raw, id, region), queryKeys.local.vendorCompleteness(id));
  const checklistRead = useVerifiedLaunchChecklist(id, enabled);
  const freshnessRead = usePreviewRead(id, enabled, `/vendor/businesses/${id}/freshness`,
    raw => workspaceFreshness(raw, id, region), ['local', 'vendor', 'freshness', id]);
  const freshness = freshnessRead.data;
  const selection = usePreviewRead<MasterItem[]>(id, enabled, `/master/businesses/${id}/items`,
    previewItems, ['local', 'master', 'business-items', id]);
  const businessMasterItems = selection.data;
  const { data: masterAmenities = [] } = useMasterAmenities();
  const updateMasterItemsMutation = useUpdateBusinessMasterItems();

  const [draft, setDraft] = useState<{ business: string; revision: number; ids: string[] } | null>(null);
  const editable = enabled && business?.businessDetailsAccess !== 'read_only' && Boolean(selection.data) && selection.isSuccess && !selection.isFetching &&
    !selection.isPlaceholderData && !updateMasterItemsMutation.isPending;
  const savedMasterIds = useMemo(
    () => businessMasterItems?.map((item) => item.id) ?? [],
    [businessMasterItems],
  );
  const selectedMasterIds = draft?.business === id && draft.revision === revision ? draft.ids : savedMasterIds;
  const canSave = editable && (selectedMasterIds.length !== savedMasterIds.length ||
    selectedMasterIds.some(itemId => !savedMasterIds.includes(itemId)));

  const toggleMasterItem = (itemId: string) => {
    if (!editable) return;
    setDraft((prev) => {
      const current = prev?.business === id && prev.revision === revision ? prev.ids : savedMasterIds;
      const ids = current.includes(itemId)
        ? current.filter((x) => x !== itemId)
        : [...current, itemId];
      return { business: id, revision, ids };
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

  if (!business) {
    return (
      <Card padding="lg">
        <p role={detail.isLoading ? 'status' : 'alert'} className="text-sm text-secondary">
          {detail.isLoading ? 'Loading current listing…' : 'Current listing identity and region could not be verified.'}
        </p>
        {!detail.isLoading && <Button variant="outline" onClick={() => void detail.refetch()}>Retry listing</Button>}
      </Card>
    );
  }

  const overview = overviewRead.data ?? {};
  const completeness = completenessRead.data;
  const score = completeness?.score ?? workspaceScore(overview.completenessScore);
  const unifiedLifecycle = resolveUnifiedBusinessLifecycle(business);
  const setupChecklist = checklistRead.data?.lifecycle.stage === unifiedLifecycle.stage ? checklistRead.data : undefined;
  const isPublic = Boolean(setupChecklist && previewListingVisibility(business, setupChecklist));
  const isUnderReview = unifiedLifecycle.stage === 'under_review' || unifiedLifecycle.stage === 'submitted';
  const isApproved = unifiedLifecycle.stage === 'approved' || unifiedLifecycle.stage === 'live';
  const isRejected = unifiedLifecycle.stage === 'changes_requested';
  const isSuspended = unifiedLifecycle.stage === 'suspended' || unifiedLifecycle.stage === 'closed';
  const isUnconfirmed = !setupChecklist;
  const servicesCount = workspaceCount(overview.counts?.services);
  const mediaCount = workspaceCount(overview.counts?.media);
  const bookingCount = workspaceCount(overview.bookingCount ?? overview.counts?.bookingRequests ?? overview.metrics?.bookings);
  const reservationCount = workspaceCount(overview.reservationCount ?? overview.metrics?.reservations);
  const leadsCount = workspaceCount(overview.leadCount ?? overview.counts?.leads ?? overview.metrics?.leads);
  const reviewsCount = workspaceCount(overview.counts?.reviews);
  const offersCount = workspaceCount(overview.counts?.offers);
  const rating = typeof overview.rating === 'number' && Number.isFinite(overview.rating) && overview.rating >= 0 && overview.rating <= 5 ? overview.rating : null;
  const showCount = (value: number | null) => value ?? 'Unavailable';

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <PageHeader
        pattern
        eyebrow="Business Workspace"
        title={business.businessName}
        subtitle="Prepare the listing, review launch requirements, and manage its activity."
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
            {isPublic ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => window.open(`/discover/business/${id}`, '_blank', 'noopener,noreferrer')}
                leftIcon={<AppIcon name="external-link" size={14} />}
              >
                View Public Page
              </Button>
            ) : null}
          </div>
        }
      />

      <BusinessNavTabs businessId={id} activeTab="overview" />

      {setupChecklist ? <SetupChecklistCard checklist={setupChecklist} compact /> : (
        <Card padding="md">
          <p role={checklistRead.isLoading ? 'status' : 'alert'} className="text-sm text-secondary">
            {checklistRead.isLoading ? 'Checking launch requirements…' : 'Current launch checklist is unavailable or disagrees with the listing status. Publication is not confirmed.'}
          </p>
          {!checklistRead.isLoading && <Button size="sm" variant="outline" onClick={() => { void detail.refetch(); void checklistRead.refetch(); }}>Retry launch checklist</Button>}
        </Card>
      )}

      <div
        className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${
          isPublic
            ? 'bg-feedback-success border-feedback-success text-primary'
            : isRejected || isSuspended
              ? 'bg-feedback-error border-feedback-error text-primary'
              : 'bg-feedback-warning border-feedback-warning text-primary'
        }`}
      >
        <div className="flex items-center gap-3">
          <div>
            <h3 className="font-bold text-sm">
              {isPublic
                ? 'Listing approved and open'
                : isApproved
                  ? 'Approved · publication not confirmed'
                  : isUnderReview
                    ? 'Verification in review'
                    : isRejected
                      ? 'Verification changes requested'
                      : isSuspended
                        ? unifiedLifecycle.label
                        : 'Private listing setup'}
            </h3>
            <p className="text-xs text-secondary">
              {isPublic
                ? 'The listing is marked approved and open. Booking eligibility is checked separately for each service.'
                : isApproved
                  ? 'Approval alone does not establish current public visibility or booking availability.'
                  : isUnderReview
                    ? 'Your verification is waiting for review. You can inspect its status without submitting again.'
                    : isRejected || isSuspended
                      ? business.rejectionReason || 'Open verification for the current requirements and next steps.'
                      : 'Prepare profile details, media, and services before requesting verification. A saved draft stays private.'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {!isPublic && !isApproved ? (
            <Button
              size="sm"
              variant={isRejected ? 'danger' : 'primary'}
              onClick={() => router.push(`/vendor/businesses/${id}/verification`)}
            >
              {isRejected || isSuspended ? 'Review verification requirements' : isUnderReview ? 'View verification status' : 'View document checklist'}
            </Button>
          ) : null}
          <Badge variant={isUnconfirmed ? 'warning' : lifecycleToneToBadgeVariant(unifiedLifecycle.tone)}>
            {isUnconfirmed ? 'Launch unconfirmed' : unifiedLifecycle.label}
          </Badge>
        </div>
      </div>

      {freshness ? (
        <Card pattern="section" patternDensity="subtle" className="p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-primary">Listing Freshness</h3>
            <p className="text-xs text-secondary">
              {(freshness.needsUpdate || !freshness.priceFresh || !freshness.availabilityFresh || !freshness.verificationFresh)
                ? 'Review pricing, availability, or verification information that needs attention.'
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
      ) : <p role="status" className="text-xs text-secondary">{freshnessRead.isLoading ? 'Checking listing freshness…' : 'Listing freshness unavailable.'}</p>}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card pattern="card" patternDensity="subtle" className="md:col-span-1">
          <CardHeader>
            <CardTitle>Profile details</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-baseline justify-between">
              <span className={score === null ? 'text-lg font-semibold text-secondary' : 'text-3xl font-black text-accent'}>{score === null ? 'Unavailable' : `${score}%`}</span>
              <span className="text-xs text-secondary">Profile completion only</span>
            </div>

            {score !== null && <div className="w-full bg-surface-muted h-2.5 rounded-full overflow-hidden" role="progressbar" aria-label="Profile completion" aria-valuenow={score} aria-valuemin={0} aria-valuemax={100}>
              <div
                className="bg-primary h-2.5 rounded-full transition-all duration-500"
                style={{ width: `${score}%` }}
              />
            </div>}
            <p className="text-xs text-secondary">Profile completion does not confirm publication or booking availability.</p>
            <div className="space-y-2 text-xs pt-2">
              <div className="flex items-center gap-2">
                <span>{servicesCount === null ? '—' : servicesCount > 0 ? '✓' : '○'}</span>
                <span>Catalogue services ({showCount(servicesCount)})</span>
              </div>
              <div className="flex items-center gap-2">
                <span>{mediaCount === null ? '—' : mediaCount > 0 ? '✓' : '○'}</span>
                <span>Media items ({showCount(mediaCount)})</span>
              </div>
              <div className="flex items-center gap-2">
                <span>{offersCount === null ? '—' : offersCount > 0 ? '✓' : '○'}</span>
                <span>Offers ({showCount(offersCount)})</span>
              </div>
              {Array.isArray(completeness?.missingFields) &&
                completeness.missingFields.length > 0 && (
                  <p className="text-xs text-warning pt-1">
                    Missing: {completeness.missingFields.join(', ')}
                  </p>
                )}
            </div>
          </CardContent>
        </Card>

        <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Card>
            <CardContent className="p-6">
              <span className="text-sm font-medium text-secondary">Booking Requests</span>
              <p className="text-xl sm:text-2xl font-bold mt-1 text-primary break-words">
                {showCount(bookingCount)}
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
              <p className="text-xl sm:text-2xl font-bold mt-1 text-primary break-words">
                {showCount(reservationCount)}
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
              <p className="text-xl sm:text-2xl font-bold mt-1 text-primary break-words">
                {showCount(leadsCount)}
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
              <p className="text-xl sm:text-2xl font-bold mt-1 text-primary break-words">
                {rating !== null && rating > 0 ? `${rating.toFixed(1)} ★` : reviewsCount === null ? 'Unavailable' : `${reviewsCount} reviews`}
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
          <CardTitle>Amenities &amp; Tags{selection.data ? ` (${selectedMasterIds.length})` : ''}</CardTitle>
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
