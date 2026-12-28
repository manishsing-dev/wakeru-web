'use client';

import { listingReadFailure, previewListingVisibility, previewCurrencyExponent, servicePreviewBookingMode, servicePreviewPriceMinor } from '@/lib/vendorDraftFlow';
import React from 'react';
import Image from 'next/image';
import { useParams, useRouter } from 'next/navigation';
import {
  useServiceCatalog,
  useVendorBusinessDetail,
} from '@/hooks/useLocal';
import {
  extractServiceDisplayFields,
  normalizeCatalogSlug,
  resolvePriceUnitLabel,
  resolveServiceTypeLabel,
} from '@/constants/serviceCatalog';
import { useRegionStore } from '@/stores/region.store';
import { usePreviewRead, previewOwnedRows, previewChecklist, previewItems } from '@/features/vendor/usePreviewRead';
import type { BusinessMedia, BusinessService, MasterItem, VendorSetupChecklistSummary } from '@/types/local.types';
import { BusinessNavTabs } from '@/features/vendor/BusinessNavTabs';
import {
  lifecycleToneToBadgeVariant,
  resolveServiceStatusPresentation,
  resolveUnifiedBusinessLifecycle,
} from '@/features/vendor/statusModel';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { EmptyState, Skeleton } from '@/design-system/components/Feedback';
import { PageHeader } from '@/design-system/components/CompactShellPrimitives';
import { Typography } from '@/design-system/components/Typography';

export default function BusinessListingPreviewPage() {
  const params = useParams();
  const router = useRouter();
  const businessId = typeof params.id === 'string' ? params.id : '';

  const storeRegion = useRegionStore((s) => s.regionCode);
  const { data: business, isLoading: loadingBiz, error: businessError, refetch: refetchBusiness } = useVendorBusinessDetail(businessId);
  const regionCode = (business?.regionCode || storeRegion || 'IN').toUpperCase();
  const catalogQuery = useServiceCatalog({
    category: business?.category,
    regionCode,
    enabled: Boolean(business?.category),
  });
  const catalog = catalogQuery.data;
  const mappedCatalog = catalogQuery.isSuccess && !catalogQuery.isFetching && !catalogQuery.isPaused &&
    catalog?.source === 'database' && catalog.regionCode === storeRegion && catalog.businessCategory?.slug === business?.category &&
    catalog.businessCategory?.mappingStatus === 'mapped';
  const servicesRead = usePreviewRead<BusinessService[]>(businessId, Boolean(business), `/services/businesses/${businessId}/manage`, raw => previewOwnedRows(raw, businessId));
  const mediaRead = usePreviewRead<BusinessMedia[]>(businessId, Boolean(business), `/vendor/businesses/${businessId}/media`, raw => previewOwnedRows(raw, businessId));
  const amenitiesRead = usePreviewRead<MasterItem[]>(businessId, Boolean(business), `/master/businesses/${businessId}/items`, previewItems);
  const checklistRead = usePreviewRead<VendorSetupChecklistSummary>(businessId, Boolean(business), `/vendor/businesses/${businessId}/setup-checklist`, raw => previewChecklist(raw, businessId));
  const services = servicesRead.data ?? [];
  const loadingServices = servicesRead.isLoading;
  const serviceError = servicesRead.isError;
  const refetchServices = servicesRead.refetch;
  const mediaList = mediaRead.data ?? [];
  const amenities = amenitiesRead.data ?? [];
  const checklist = checklistRead.data;

  const coverMedia = mediaList.find((m) => m.mediaType === 'cover') || mediaList[0];
  const coverImage = business?.coverImageUrl || coverMedia?.url || null;

  if (loadingBiz && !business) {
    return (
      <div className="mx-auto max-w-7xl space-y-4">
        <Skeleton height={56} />
        <Skeleton height={240} />
        <Skeleton height={180} />
      </div>
    );
  }

  if (!business) {
    return (
      <div className="mx-auto max-w-7xl">
        <EmptyState
          icon="building"
          title="Listing preview unavailable"
          description={listingReadFailure(businessError)}
          actionLabel="Retry preview"
          onAction={() => void refetchBusiness()}
        />
      </div>
    );
  }

  const lifecycle = resolveUnifiedBusinessLifecycle({
    status: business.status,
    kycState: business.kycState,
    verificationStatus: business.verificationStatus,
    isOpen: business.isOpen,
    rejectionReason: business.rejectionReason,
  });

  const publiclyVisible=business.regionCode===storeRegion && previewListingVisibility(business,checklist);
  const displayLifecycle = !publiclyVisible && lifecycle.stage==='live'
    ? { ...lifecycle, label: 'Public visibility unconfirmed', description: 'Current launch status could not be confirmed. This is a private simulation.', tone: 'warning' as const }
    : lifecycle;
  const activeServices = services.filter((s) => s.status !== 'archived');

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <PageHeader
        pattern
        eyebrow="Customer View Simulation"
        title={`Preview: ${business.businessName}`}
        subtitle="See how travelers will view your listing before submitting for admin approval."
        backLabel="Business"
        onBack={() => router.push(`/vendor/businesses/${businessId}`)}
        actions={
          <div className="flex flex-wrap gap-2">
            {publiclyVisible ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => window.open(`/discover/business/${businessId}`, '_blank', 'noopener,noreferrer')}
              >
                Open Public URL
              </Button>
            ) : null}
            {lifecycle.canSubmitForReview ? (
              <Button
                size="sm"
                variant="primary"
                onClick={() => router.push(`/vendor/businesses/${businessId}/verification`)}
              >
                {lifecycle.stage === 'changes_requested'
                  ? 'Fix & Submit Verification'
                  : 'Go to KYC Submission'}
              </Button>
            ) : null}
          </div>
        }
      />

      <BusinessNavTabs businessId={businessId} activeTab="preview" />
      {catalogQuery.isError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-feedback-error-border bg-feedback-error-background p-3 text-xs text-feedback-error-text"
        >
          <span>Unable to load regional catalog labels. Showing saved keys only.</span>
          <Button size="sm" variant="outline" onClick={() => void catalogQuery.refetch()}>
            Retry catalog
          </Button>
        </div>
      ) : null}
      {!publiclyVisible && (
        <p role="status" className="rounded-control border border-default bg-surface p-3 text-sm font-semibold text-primary">
          {business.status==='draft'?'Draft · Not visible to travelers':'Private preview · Public visibility not confirmed'}
        </p>
      )}

      <div
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4"
        style={{
          borderColor: 'var(--token-semantic-colors-border-light)',
          backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
        }}
      >
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={lifecycleToneToBadgeVariant(displayLifecycle.tone)} size="sm">
              {displayLifecycle.label}
            </Badge>
            {checklist ? (
              <Badge variant="neutral" size="sm">
                Setup {checklist.completedCount} / {checklist.totalCount} complete
              </Badge>
            ) : null}
          </div>
          <p className="text-xs text-secondary">{displayLifecycle.description}</p>
        </div>
        {checklist?.nextStep ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => router.push(checklist.nextStep!.href)}
          >
            Next: {checklist.nextStep.ctaLabel}
          </Button>
        ) : null}
      </div>

      {checklistRead.isError || mediaRead.isError || amenitiesRead.isError ? (
        <div role="alert" className="rounded-control border border-default bg-surface p-3 text-sm text-secondary">
          Some preview information is unavailable. No missing information or public visibility is inferred.
          <Button size="sm" variant="outline" onClick={() => { void checklistRead.refetch(); void mediaRead.refetch(); void amenitiesRead.refetch(); }}>Retry preview details</Button>
        </div>
      ) : null}

      {/* Hero Preview Card */}
      <Card variant="outlined" padding="none" className="overflow-hidden">
        {coverImage ? (
          <div className="relative h-64 w-full bg-surface-muted">
            <Image
              src={coverImage}
              alt={business.businessName}
              fill
              unoptimized
              className="object-cover"
            />
          </div>
        ) : (
          <div className="flex h-48 w-full flex-col items-center justify-center gap-2 bg-surface-muted text-secondary">
            <AppIcon name="image" size={28} />
            <p className="text-xs">{mediaRead.isLoading ? 'Loading media…' : mediaRead.isError ? 'Cover photo unavailable' : 'No cover photo uploaded yet'}</p>
            <Button
              size="sm"
              variant="outline"
              onClick={() => router.push(`/vendor/businesses/${businessId}/media`)}
            >
              Upload Cover Photo
            </Button>
          </div>
        )}

        <div className="space-y-4 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="neutral" size="sm">
                  {business.category ? String(business.category).toUpperCase() : 'CATEGORY UNAVAILABLE'}
                </Badge>
                {publiclyVisible ? (
                  <Badge variant="success" size="sm">
                    Verified Direct Host
                  </Badge>
                ) : null}
              </div>
              <Typography variant="h2" weight="bold" color="textPrimary">
                {business.businessName}
              </Typography>
              <p className="text-xs text-secondary flex items-center gap-1.5">
                <AppIcon name="map-pin" size={14} />
                <span>
                  {[business.address, business.city, business.state, business.country]
                    .filter(Boolean)
                    .join(', ')}
                </span>
              </p>
            </div>
            <div className="text-right text-xs text-secondary space-y-1">
              {business.phone ? <p>Phone: {business.phone}</p> : null}
              {business.email ? <p>Email: {business.email}</p> : null}
            </div>
          </div>

          <p className="text-sm leading-relaxed text-primary">
            {business.description || 'No description added yet. Add a clear summary for travelers.'}
          </p>

          {amenities.length > 0 ? (
            <div className="flex flex-wrap gap-1.5 pt-2">
              {amenities.map((a) => (
                <span
                  key={a.id}
                  className="rounded-full bg-surface-muted px-2.5 py-1 text-xs text-secondary"
                >
                  {a.name}
                </span>
              ))}
            </div>
          ) : null}
        </div>
      </Card>

      {/* Gallery Preview */}
      {mediaList.length > 0 ? (
        <Card variant="outlined" padding="md" className="space-y-3">
          <div className="flex items-center justify-between">
            <Typography variant="h3" weight="bold" color="textPrimary">
              Venue Media ({mediaList.length})
            </Typography>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => router.push(`/vendor/businesses/${businessId}/media`)}
            >
              Manage Media
            </Button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {mediaList.map((m) => (
              <div key={m.id} className="space-y-1">
                <div className="relative h-28 w-full overflow-hidden rounded-lg border border-default">
                  <Image
                    src={m.url}
                    alt={m.altText || m.mediaType}
                    fill
                    unoptimized
                    className="object-cover"
                  />
                </div>
                <div className="flex items-center justify-between gap-1 text-[10px]">
                  <span className="capitalize text-secondary">{m.mediaType}</span>
                  <Badge
                    variant={
                      m.moderationStatus === 'APPROVED'
                        ? 'success'
                        : m.moderationStatus === 'REJECTED'
                          ? 'danger'
                          : 'warning'
                    }
                    size="sm"
                  >
                    {m.moderationStatus || 'PENDING'}
                  </Badge>
                </div>
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      {/* Services Preview */}
      <Card variant="outlined" padding="md" className="space-y-3">
        <div className="flex items-center justify-between">
          <Typography variant="h3" weight="bold" color="textPrimary">
            Services preview ({loadingServices?'Loading':serviceError?'Unavailable':activeServices.length})
          </Typography>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => router.push(`/vendor/businesses/${businessId}/services`)}
          >
            Manage Services
          </Button>
        </div>

        {loadingServices ? (
          <Skeleton height={100} />
        ) : serviceError ? (
          <EmptyState compact contained={false} icon="tag" title="Services unavailable" description="Current service data could not be verified." actionLabel="Retry services" onAction={()=>void refetchServices()}/>
        ) : activeServices.length === 0 ? (
          <EmptyState
            compact
            contained={false}
            icon="tag"
            title="No Services Added"
            description="Travelers cannot send booking inquiries until at least one service is configured."
            actionLabel="Add Service"
            onAction={() => router.push(`/vendor/businesses/${businessId}/services?create=1`)}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {activeServices.map((svc) => {
              const { imageUrl, facilities } = extractServiceDisplayFields(svc);
              const presentation = resolveServiceStatusPresentation(svc);
              const matchedType = catalog?.serviceTypes.find(
                (opt) => normalizeCatalogSlug(opt.slug) === normalizeCatalogSlug(svc.serviceType) && opt.isActive === true,
              );
              const caps = mappedCatalog ? matchedType?.capabilities ?? null : null;
              const typeLabel = resolveServiceTypeLabel(svc.serviceType, catalog);
              const isUnmappedInCatalog = Boolean(catalog && !matchedType);
              const isQuoteOnly=caps?.isQuoteOnly===true;
              const priceMinor=servicePreviewPriceMinor(svc.basePriceMinor??svc.priceMinor);
              const mode=servicePreviewBookingMode(business,svc,caps,publiclyVisible);
              const exponent=previewCurrencyExponent(svc.currency);
              const unitLabel = resolvePriceUnitLabel(svc.priceUnit, catalog);
              return (
                <div
                  key={svc.id}
                  className="rounded-xl border p-3.5 space-y-2"
                  style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-sm text-primary truncate">
                        {svc.serviceName || svc.name}
                      </p>
                      <p className="text-xs text-secondary">
                        {typeLabel}
                        {!isQuoteOnly && svc.maxCapacity ? ` · Up to ${svc.maxCapacity} guests` : ''}
                      </p>
                      {isUnmappedInCatalog ? (
                        <p className="text-[11px] text-warning">
                          Saved type &lsquo;{svc.serviceType || 'other'}&rsquo; is not active in the regional catalog.
                        </p>
                      ) : null}
                    </div>
                    <Badge variant={presentation.variant} size="sm">
                      {presentation.label}
                    </Badge>
                  </div>
                  {imageUrl ? (
                    <div className="relative h-32 w-full overflow-hidden rounded-lg">
                      <Image
                        src={imageUrl}
                        alt={svc.serviceName || svc.name || 'Service'}
                        fill
                        unoptimized
                        className="object-cover"
                      />
                    </div>
                  ) : null}
                  <p className="text-xs text-secondary line-clamp-2">
                    {svc.description || 'No description provided.'}
                  </p>
                  {facilities.length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {facilities.slice(0, 4).map((f) => (
                        <span
                          key={f}
                          className="rounded bg-surface-muted px-2 py-0.5 text-[10px] text-secondary"
                        >
                          {f}
                        </span>
                      ))}
                    </div>
                  ) : null}
                  <div className="flex items-center justify-between pt-1 border-t border-default">
                    <span className="font-bold text-sm text-primary tabular-nums">
                      {isQuoteOnly && priceMinor === 0 ? (
                        'Quote on request'
                      ) : (
                        <>
                          {priceMinor===null?'Price unavailable':exponent!==null?new Intl.NumberFormat('en-US',{style:'currency',currency:svc.currency!,minimumFractionDigits:exponent,maximumFractionDigits:exponent}).format(priceMinor/10**exponent):'Currency unavailable'}
                          <span className="ml-1 text-xs font-normal text-secondary">
                            {unitLabel}
                          </span>
                        </>
                      )}
                    </span>
                    <span className="text-[11px] text-tertiary">
                      {mode==='unavailable'?'Preview only · Booking unavailable':mode==='unverified'?'Booking mode unverified':mode==='quote'?'Quote on request':mode==='slot'?'Time-slot request · availability required':'Booking request · availability required'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
