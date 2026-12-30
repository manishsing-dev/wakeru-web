'use client';

import { vendorCatalogServiceCount } from '@/lib/vendorServiceDirectory';

import { listingReadFailure } from '@/lib/vendorDraftFlow';
import React, { useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { LeafletMap } from '@/components/map/LeafletMap';
import { ListingTimeZoneEditor } from '@/features/vendor/ListingTimeZoneEditor';
import { BusinessNavTabs } from '@/features/vendor/BusinessNavTabs';
import {
  GeoCascadingSelects,
  type GeoLocationSelection,
} from '@/features/vendor/GeoCascadingSelects';
import {
  useUpdateVendorBusiness,
  useVendorBookingRequests,
  useVendorBusinessDetail,
  useVendorLeadCount,
  useVendorOffers,
  useVendorReviews,
  useVendorServices,
} from '@/hooks/useLocal';
import { showToast } from '@/stores/toast.store';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { PageHeader } from '@/design-system/components/CompactShellPrimitives';
import { Skeleton } from '@/design-system/components/Feedback';
import { EmptyState } from '@/design-system/components/Feedback';
import { Input } from '@/design-system/components/Input';
import { Modal } from '@/design-system/components/Modal';
import { KpiStrip, type KpiStripItem } from '@/design-system/components/StatCard';
import { Typography } from '@/design-system/components/Typography';

export default function VendorBusinessManagePage() {
  const params = useParams();
  const router = useRouter();
  const businessId = typeof params.id === 'string' ? params.id : '';

  const [editDetailsOpen, setEditDetailsOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editGeo, setEditGeo] = useState<GeoLocationSelection>({
    countryIso2: '',
    countryName: '',
    stateCode: '',
    stateName: '',
    city: '',
  });

  const { data: business, isLoading, error: businessError, refetch } = useVendorBusinessDetail(businessId);
  const servicesRead = useVendorServices(businessId, true);
  const serviceCount = vendorCatalogServiceCount(servicesRead);
  const { data: offers = [] } = useVendorOffers(businessId, true);
  const { data: bookings = [] } = useVendorBookingRequests(businessId, true);
  const { data: reviews = [] } = useVendorReviews(businessId, true);
  const { data: leadTotal, isLoading: leadsLoading } = useVendorLeadCount(businessId, true);

  const updateBusiness = useUpdateVendorBusiness();

  const kpis = useMemo<KpiStripItem[]>(() => {
    const verified = String(business?.verificationStatus || '').toUpperCase() === 'VERIFIED';
    return [
      {
        label: 'Verification',
        value: verified ? 'Verified' : String(business?.verificationStatus || 'Pending'),
        tone: verified ? 'success' : 'warning',
      },
      {
        label: 'Completeness',
        value: `${business?.completenessScore ?? 0}%`,
        tone: 'accent',
      },
      {
        label: 'Services',
        value: serviceCount,
        tone: 'neutral',
      },
      {
        label: 'Rating',
        value: business?.rating ? `${business.rating.toFixed(1)} ★` : '—',
        tone: 'neutral',
      },
    ];
  }, [business, serviceCount]);

  if (isLoading && !business) {
    return (
      <div className="space-y-4">
        <Skeleton height={48} />
        <Skeleton height={180} />
      </div>
    );
  }

  if (!business) {
    return (
      <Card variant="outlined" padding="md">
        <EmptyState
          compact
          contained={false}
          icon="briefcase"
          title="Listing unavailable"
          description={listingReadFailure(businessError)}
          actionLabel="Retry listing"
          onAction={() => void refetch()}
        />
      </Card>
    );
  }

  const openEditDetails = () => {
    if (!business) return;
    setEditName(business.businessName || '');
    setEditDesc(business.description || '');
    setEditAddress(business.address || '');
    setEditGeo({
      countryIso2: '',
      countryName: business.country || 'India',
      stateCode: '',
      stateName: business.state || '',
      city: business.city || '',
      lat: business.latitude,
      lng: business.longitude,
    });
    setEditDetailsOpen(true);
  };

  const handleSaveDetails = (e: React.FormEvent) => {
    e.preventDefault();
    if (!business) return;
    if (!editName.trim() || !editAddress.trim() || !editGeo.city.trim()) {
      showToast.warning('Missing Info', 'Business name, street address, and city are required.');
      return;
    }
    updateBusiness.mutate(
      {
        id: business.id,
        data: {
          businessName: editName.trim(),
          description: editDesc.trim() || (business.description ? '' : undefined),
          address: editAddress.trim(),
          city: editGeo.city.trim(),
          state: editGeo.stateName.trim() || undefined,
          country: editGeo.countryName.trim() || business.country || 'India',
          ...(typeof editGeo.lat === 'number' ? { latitude: editGeo.lat } : {}),
          ...(typeof editGeo.lng === 'number' ? { longitude: editGeo.lng } : {}),
        },
      },
      {
        onSuccess: () => {
          setEditDetailsOpen(false);
          showToast.success('Updated', 'Listing location & details saved.');
          void refetch();
        },
        onError: (err) => showToast.fromError(err, 'Update Failed'),
      },
    );
  };

  const verified = String(business.verificationStatus || '').toUpperCase() === 'VERIFIED';
  const currentlyOpen = business.isOpen !== false && business.status !== 'inactive';

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow={`${business.city}${business.country ? `, ${business.country}` : ''} · ${String(business.category).toUpperCase()}`}
        title={business.businessName}
        backLabel="Vendor Hub"
        onBack={() => router.push('/vendor')}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              isLoading={updateBusiness.isPending}
              onClick={() =>
                updateBusiness.mutate(
                  {
                    id: business.id,
                    data: {
                      isOpen: !currentlyOpen,
                      status: currentlyOpen ? 'inactive' : 'active',
                    },
                  },
                  {
                    onSuccess: () => {
                      showToast.success(
                        currentlyOpen ? 'Listing Paused' : 'Listing Live',
                        currentlyOpen
                          ? 'Temporarily hidden from traveler search.'
                          : 'Visible in local discovery again.',
                      );
                      void refetch();
                    },
                  },
                )
              }
            >
              {currentlyOpen ? 'Pause Listing' : 'Open Listing'}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => router.push(`/vendor/businesses/${business.id}/preview`)}
            >
              Preview
            </Button>
            {!verified ? (
              <Button
                variant="primary"
                size="sm"
                onClick={() => router.push(`/vendor/businesses/${business.id}/verification`)}
              >
                {String(business.verificationStatus || '').toUpperCase() === 'REJECTED'
                  ? 'Fix & Resubmit KYC'
                  : String(business.verificationStatus || '').toUpperCase() === 'UNDER_REVIEW'
                    ? 'KYC Status'
                    : 'Upload KYC Docs'}
              </Button>
            ) : null}
          </div>
        }
      />

      <BusinessNavTabs businessId={businessId} activeTab="details" />

      <div className="space-y-4">
        <KpiStrip items={kpis} ariaLabel="Listing summary metrics" />
        <Card variant="outlined" padding="md" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <Typography variant="h3" weight="bold" color="textPrimary">
                Listing Details &amp; Location
              </Typography>
              <Typography variant="caption" color="textSecondary">
                Update public address, coordinates, or listing description.
              </Typography>
            </div>
            <Button size="sm" variant="outline" onClick={openEditDetails}>
              Edit Location &amp; Info
            </Button>
          </div>
          <Typography variant="caption" color="textSecondary">
            Address: {[business.address, business.city, business.state, business.country].filter(Boolean).join(', ') || '—'}
          </Typography>
          {business.description ? (
            <Typography variant="body" color="textPrimary">
              {business.description}
            </Typography>
          ) : null}
        </Card>

        <ListingTimeZoneEditor key={`${business.id}:${business.vendorId}:${business.regionCode}:${business.timeZone}`} business={business} refresh={() => { void refetch(); }} />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[
            {
              title: 'Catalog Services',
              value: typeof serviceCount === 'number' ? `${serviceCount} listed` : serviceCount,
              cta: 'Manage Services',
              href: `/vendor/businesses/${businessId}/services`,
            },
            {
              title: 'Promotional Offers',
              value: `${offers.length} active`,
              cta: 'Manage Offers',
              href: `/vendor/businesses/${businessId}/offers`,
            },
            {
              title: 'Booking Requests',
              value: `${bookings.length} recent`,
              cta: 'Open Queue',
              href: `/vendor/businesses/${businessId}/bookings`,
            },
            {
              title: 'Guest Reviews',
              value: `${reviews.length} reviews`,
              cta: 'Reply to Reviews',
              href: `/vendor/businesses/${businessId}/reviews`,
            },
            {
              title: 'Traveler Leads',
              value: leadTotal !== undefined ? `${leadTotal} inquiries` : leadsLoading ? 'Checking inquiries…' : 'Inquiries unavailable',
              cta: 'View Leads',
              href: `/vendor/businesses/${businessId}/leads`,
            },
          ].map((panel) => (
            <Card key={panel.href} variant="outlined" padding="sm" className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <Typography variant="caption" color="textSecondary">
                  {panel.title}
                </Typography>
                <Typography variant="body" weight="bold" color="textPrimary">
                  {panel.value}
                </Typography>
              </div>
              <Button size="sm" variant="outline" onClick={() => router.push(panel.href)}>
                {panel.cta}
              </Button>
            </Card>
          ))}
        </div>
      </div>

      <section id="map-pin" className="scroll-mt-20">
        <ListingMapPin
          key={`${business.id}:${business.latitude}:${business.longitude}`}
          businessId={business.id}
          latitude={business.latitude}
          longitude={business.longitude}
        />
      </section>

      <Modal
        isOpen={editDetailsOpen}
        onClose={() => setEditDetailsOpen(false)}
        title="Edit Listing Location & Info"
        size="lg"
      >
        <form onSubmit={handleSaveDetails} className="space-y-4">
          <Input
            label="Business Name"
            required
            value={editName}
            onChangeText={setEditName}
          />
          <Input
            label="Street Address"
            required
            value={editAddress}
            onChangeText={setEditAddress}
          />
          <GeoCascadingSelects value={editGeo} onChange={setEditGeo} />
          <Input
            label="Description"
            value={editDesc}
            onChangeText={setEditDesc}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setEditDetailsOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" isLoading={updateBusiness.isPending}>
              Save Details
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

function ListingMapPin({ businessId, latitude, longitude }: {
  businessId: string;
  latitude?: number | null;
  longitude?: number | null;
}) {
  const router = useRouter();
  const update = useUpdateVendorBusiness();
  const [lat, setLat] = useState(latitude || longitude ? String(latitude ?? '') : '');
  const [lng, setLng] = useState(latitude || longitude ? String(longitude ?? '') : '');
  const [error, setError] = useState('');
  const coordinates = { latitude: Number(lat), longitude: Number(lng) };
  const valid = Boolean(lat.trim() && lng.trim())
    && Math.abs(coordinates.latitude) <= 90 && Math.abs(coordinates.longitude) <= 180
    && (coordinates.latitude !== 0 || coordinates.longitude !== 0);
  const savedPinValid = typeof latitude === 'number' && typeof longitude === 'number'
    && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180
    && (latitude !== 0 || longitude !== 0);
  const overview = `/vendor/businesses/${businessId}/overview`;

  return (
    <Card padding="md">
      <form className="space-y-3" onSubmit={async event => {
        event.preventDefault();
        if (!valid) {
          setError('Choose a map pin or enter valid latitude and longitude.');
          return;
        }
        setError('');
        try {
          await update.mutateAsync({ id: businessId, data: coordinates });
          router.push(overview);
        } catch (saveError) {
          showToast.fromError(saveError, 'Unable to save the map pin');
        }
      }}>
        <h2 className="text-sm font-semibold">Set map pin</h2>
        <LeafletMap
          height={240}
          initialRegion={savedPinValid ? { latitude: latitude!, longitude: longitude! } : { latitude: 20.59, longitude: 78.96 }}
          markers={valid ? [{ id: businessId, ...coordinates, name: 'Listing location', type: 'stop' }] : []}
          onMapPress={point => {
            setLat(String(point.latitude));
            setLng(String(point.longitude));
            setError('');
          }}
        />
        <p className="text-xs text-secondary">Choose the exact listing location on the map, or enter verified latitude and longitude manually if the map is unavailable. The default map view is not a saved pin.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Latitude" type="number" step="any" value={lat} onChangeText={setLat} />
          <Input label="Longitude" type="number" step="any" value={lng} onChangeText={setLng} />
        </div>
        {error ? <p role="alert" className="text-sm text-error">{error}</p> : null}
        <Button type="submit" isLoading={update.isPending}>Save map pin</Button>
      </form>
    </Card>
  );
}
