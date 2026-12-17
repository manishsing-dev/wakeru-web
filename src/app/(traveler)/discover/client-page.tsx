'use client';

import React, { useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  useBusinessCategories,
  useDestinationBusinesses,
  useEligibleCampaigns,
  useMasterBootstrap,
  useMasterDestinations,
  useMasterDiscoverFilters,
  useNearbyBusinesses,
  useRecordAdEvent,
} from '@/hooks/useLocal';
import { useTranslation } from '@/lib/i18n';
import { formatCurrency } from '@/lib/formatters';
import { CURATED_TRAVEL_COVERS, getTripCoverImage } from '@/lib/tripImage';
import { getRegionMeta, useRegionStore, type MarketplaceRegionCode } from '@/stores/region.store';
import { useWishlistStore } from '@/stores/wishlist.store';
import type { Business } from '@/types/local.types';
import { BalanceGlobeArtwork } from '@/components/dashboard/DashboardArtwork';
import { BackgroundPattern } from '@/components/background-patterns';
import { AppIcon, type AppIconName } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
import { GlassCard } from '@/design-system/components/GlassCard';
import { Input } from '@/design-system/components/Input';
import { Typography } from '@/design-system/components/Typography';

type CategoryFilter = string;
type SortOption = 'recommended' | 'distance' | 'rating' | 'price_asc' | 'price_desc';

function computeHaversineKm(
  lat1?: number,
  lng1?: number,
  lat2?: number,
  lng2?: number,
): number | undefined {
  if (
    typeof lat1 !== 'number' ||
    typeof lng1 !== 'number' ||
    typeof lat2 !== 'number' ||
    typeof lng2 !== 'number'
  ) {
    return undefined;
  }
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function getCategoryIcon(slugOrLabel: string): AppIconName {
  const s = slugOrLabel.toLowerCase();
  if (s === 'all') return 'sparkles';
  if (
    s.includes('hotel') ||
    s.includes('stay') ||
    s.includes('homestay') ||
    s.includes('hostel') ||
    s.includes('resort')
  ) {
    return 'hotel';
  }
  if (
    s.includes('restaurant') ||
    s.includes('dining') ||
    s.includes('cafe') ||
    s.includes('bakery') ||
    s.includes('food')
  ) {
    return 'utensils';
  }
  if (s.includes('cab') || s.includes('taxi') || s.includes('transport') || s.includes('rental') || s.includes('bike')) {
    return 'car';
  }
  if (s.includes('tour') || s.includes('activity') || s.includes('experience')) {
    return 'camera';
  }
  return 'compass';
}

const FALLBACK_CATEGORY_TABS: Array<{ key: CategoryFilter; label: string; icon: AppIconName }> = [
  { key: 'ALL', label: 'All', icon: 'sparkles' },
  { key: 'STAY', label: 'Hotels', icon: 'hotel' },
  { key: 'RESORT', label: 'Resorts', icon: 'compass' },
  { key: 'DINING', label: 'Dining', icon: 'utensils' },
  { key: 'CAFE', label: 'Cafes', icon: 'coffee' },
  { key: 'ACTIVITY', label: 'Tours', icon: 'camera' },
  { key: 'RENTAL', label: 'Rentals', icon: 'car' },
];

const REGION_DEFAULT_COORDS: Record<MarketplaceRegionCode, { lat: number; lng: number }> = {
  IN: { lat: 15.2993, lng: 74.124 },
  US: { lat: 40.7128, lng: -74.006 },
  EU: { lat: 48.8566, lng: 2.3522 },
  SEA: { lat: 1.3521, lng: 103.8198 },
};

interface MasterDestItem {
  city?: string;
  name?: string;
  country?: string;
  regionCode?: string;
  translations?: Record<string, string>;
}

const SHARED_SELECT_STYLE: React.CSSProperties = {
  minHeight: 'var(--token-semantic-sizes-touch-target-min)',
  borderRadius: 'var(--token-semantic-radii-control)',
  borderWidth: 'var(--token-semantic-borders-default)',
  borderStyle: 'solid',
  borderColor: 'var(--token-component-colors-input-border)',
  backgroundColor: 'var(--token-component-colors-input-background)',
  color: 'var(--token-component-colors-input-text)',
};

export default function DiscoverClientPage() {
  const router = useRouter();
  const { tMaster } = useTranslation();
  const desktopTabsRef = useRef<HTMLDivElement | null>(null);
  const regionCode = useRegionStore((s) => s.regionCode);
  const regionMeta = getRegionMeta(regionCode);
  const [coordsOverride, setCoordsOverride] = useState<{ lat: number; lng: number } | null>(null);
  const coords = coordsOverride ?? REGION_DEFAULT_COORDS[regionCode];
  const setCoords = setCoordsOverride;
  const [selectedCity, setSelectedCity] = useState<string>('ALL');
  const [category, setCategory] = useState<CategoryFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('recommended');
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [checkInDate, setCheckInDate] = useState('');
  const [checkOutDate, setCheckOutDate] = useState('');
  const [guestsCount, setGuestsCount] = useState('2');
  const [groupSplitSize, setGroupSplitSize] = useState(1);
  const [showPlanningFilters, setShowPlanningFilters] = useState(false);

  const favoriteIds = useWishlistStore((s) => s.favoriteIds);
  const toggleFavorite = useWishlistStore((s) => s.toggleFavorite);

  const { data: eligibleCampaigns = [] } = useEligibleCampaigns(
    category === 'ALL' ? undefined : category,
    selectedCity === 'ALL' ? undefined : selectedCity,
  );
  const recordAdEvent = useRecordAdEvent();

  const { data: destinationsRaw } = useMasterDestinations();
  const { activeBusinessCategories } = useMasterBootstrap(regionCode);
  const { data: discoverFilters } = useMasterDiscoverFilters(regionCode);
  const { data: masterBusinessCategories = [] } = useBusinessCategories();

  const categoryTabs = useMemo<Array<{ key: CategoryFilter; label: string; icon: AppIconName }>>(() => {
    const sourceCategories =
      activeBusinessCategories && activeBusinessCategories.length > 0
        ? activeBusinessCategories
        : masterBusinessCategories.length > 0
          ? masterBusinessCategories
          : [];
    if (sourceCategories.length > 0) {
      return [
        { key: 'ALL', label: 'All', icon: 'sparkles' },
        ...sourceCategories.map((cat) => ({
          key: String(cat.slug || cat.id || '').toUpperCase(),
          label: tMaster(cat, cat.name || String(cat.slug || '')),
          icon: getCategoryIcon(String(cat.slug || cat.name || '')),
        })),
      ];
    }
    if (discoverFilters?.categoryFilters) {
      const rawValues = Object.values(discoverFilters.categoryFilters);
      const allOpts = rawValues.flatMap((v) =>
        Array.isArray(v) ? v : [],
      );
      if (allOpts.length > 0) {
        return [
          { key: 'ALL', label: 'All', icon: 'sparkles' },
          ...allOpts.map((opt) => ({
            key: String(opt.id || opt.slug || '').toUpperCase(),
            label: opt.label || String(opt.slug || opt.id || ''),
            icon: getCategoryIcon(String(opt.slug || opt.label || '')),
          })),
        ];
      }
    }
    return FALLBACK_CATEGORY_TABS;
  }, [activeBusinessCategories, discoverFilters, masterBusinessCategories, tMaster]);

  const destinationRecords = useMemo<MasterDestItem[]>(() => {
    const raw = destinationsRaw as { destinations?: MasterDestItem[] } | MasterDestItem[] | undefined;
    const list = Array.isArray(raw) ? raw : raw?.destinations || [];
    const regional = list.filter(
      (item) => !item.regionCode || item.regionCode.toUpperCase() === regionCode,
    );
    return regional.length > 0 ? regional : list;
  }, [destinationsRaw, regionCode]);

  const selectedDestCountry = useMemo(() => {
    if (selectedCity === 'ALL') return regionMeta.label;
    const matched = destinationRecords.find(
      (d) => (d.city || d.name || '').toLowerCase() === selectedCity.toLowerCase(),
    );
    return matched?.country || regionMeta.label;
  }, [destinationRecords, regionMeta.label, selectedCity]);

  const {
    data: nearbyBusinesses = [],
    isLoading: loadingNearby,
    isError: nearbyError,
    refetch: refetchNearby,
  } = useNearbyBusinesses(
    coords.lat,
    coords.lng,
    undefined,
    category === 'ALL' ? undefined : category,
  );
  const {
    data: cityBusinesses = [],
    isLoading: loadingCity,
    refetch: refetchCity,
  } = useDestinationBusinesses(
    selectedCity === 'ALL' ? undefined : selectedCity,
    selectedDestCountry,
    category === 'ALL' ? undefined : category,
  );

  const destinations = useMemo<string[]>(() => {
    const names = destinationRecords
      .map((d) => tMaster(d, d.city || d.name || ''))
      .filter((v): v is string => Boolean(v));
    return Array.from(new Set(['ALL', ...names]));
  }, [destinationRecords, tMaster]);

  const activeSource = selectedCity === 'ALL' ? nearbyBusinesses : cityBusinesses;
  const isLoading =
    (selectedCity === 'ALL' ? loadingNearby : loadingCity) && activeSource.length === 0;

  const filteredBusinesses = useMemo<Business[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = activeSource.filter((b) => {
      if (verifiedOnly && b.verificationStatus !== 'VERIFIED') return false;
      if (!q) return true;
      return (
        (b.businessName || '').toLowerCase().includes(q) ||
        (b.city || '').toLowerCase().includes(q) ||
        (b.description || '').toLowerCase().includes(q)
      );
    });

    const sorted = [...list];
    if (sortBy === 'distance') {
      sorted.sort((a, b) => {
        const da =
          a.distanceKm ??
          computeHaversineKm(coords.lat, coords.lng, a.latitude, a.longitude) ??
          Number.MAX_SAFE_INTEGER;
        const db =
          b.distanceKm ??
          computeHaversineKm(coords.lat, coords.lng, b.latitude, b.longitude) ??
          Number.MAX_SAFE_INTEGER;
        return da - db;
      });
    } else if (sortBy === 'rating') {
      sorted.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
    } else if (sortBy === 'price_asc') {
      sorted.sort(
        (a, b) =>
          (a.services?.[0]?.basePriceMinor ?? a.priceMinor ?? Number.MAX_SAFE_INTEGER) -
          (b.services?.[0]?.basePriceMinor ?? b.priceMinor ?? Number.MAX_SAFE_INTEGER),
      );
    } else if (sortBy === 'price_desc') {
      sorted.sort(
        (a, b) =>
          (b.services?.[0]?.basePriceMinor ?? b.priceMinor ?? 0) -
          (a.services?.[0]?.basePriceMinor ?? a.priceMinor ?? 0),
      );
    }
    return sorted;
  }, [activeSource, verifiedOnly, searchQuery, sortBy, coords.lat, coords.lng]);

  const hasActiveFilters = Boolean(
    searchQuery.trim() || category !== 'ALL' || selectedCity !== 'ALL' || verifiedOnly,
  );

  const clearAllFilters = () => {
    setSearchQuery('');
    setCategory('ALL');
    setSelectedCity('ALL');
    setVerifiedOnly(false);
    setSortBy('recommended');
  };

  const buildBusinessUrl = (bizId: string) => {
    const qp = new URLSearchParams();
    if (checkInDate) qp.set('checkIn', checkInDate);
    if (checkOutDate) qp.set('checkOut', checkOutDate);
    if (guestsCount && guestsCount !== '2') qp.set('guests', guestsCount);
    const qs = qp.toString();
    return qs ? `/discover/business/${bizId}?${qs}` : `/discover/business/${bizId}`;
  };

  const handleUseMyLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setSelectedCity('ALL');
        setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      },
      () => {
        // Keep current fallback coords silently if permission denied
      },
      { timeout: 6000 },
    );
  };

  const handleToggleCompare = (id: string) => {
    setCompareIds((prev) =>
      prev.includes(id)
        ? prev.filter((item) => item !== id)
        : prev.length >= 4
          ? [...prev.slice(1), id]
          : [...prev, id],
    );
  };

  const scrollDesktopCategories = (direction: -1 | 1) => {
    const el = desktopTabsRef.current;
    if (!el) return;
    el.scrollBy({ left: direction * 220, behavior: 'smooth' });
  };

  const heroCoverUrl =
    selectedCity !== 'ALL'
      ? getTripCoverImage({ title: selectedCity })
      : CURATED_TRAVEL_COVERS.beach[1];

  return (
    <div className="w-full min-w-0 space-y-4 sm:space-y-5">
      {/* Atmospheric Destination Hero Banner */}
      <section
        className="relative isolate overflow-hidden border px-4 py-5 sm:px-6 sm:py-6"
        style={{
          borderRadius: 'var(--token-semantic-radii-card)',
          backgroundColor: 'var(--token-semantic-colors-surface-raised)',
          borderColor: 'var(--token-semantic-colors-border-subtle)',
          boxShadow: 'var(--token-semantic-shadows-card)',
        }}
      >
        <BackgroundPattern
          variant="hero"
          placement="corner-tl"
          density="subtle"
          className="absolute inset-0 z-0"
        />
        {/* Scenic destination backdrop masked smoothly to avoid colliding with copy */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-full sm:w-[66%] overflow-hidden"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={heroCoverUrl}
            alt=""
            className="h-full w-full object-cover opacity-35 sm:opacity-75"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(to right, var(--token-semantic-colors-surface-raised) 6%, color-mix(in oklab, var(--token-semantic-colors-surface-raised) 82%, transparent) 42%, color-mix(in oklab, var(--token-semantic-colors-surface-raised) 18%, transparent) 100%)',
            }}
          />
          <div
            className="absolute inset-x-0 bottom-0 h-16 sm:hidden"
            style={{
              background:
                'linear-gradient(to top, var(--token-semantic-colors-surface-raised) 15%, transparent 100%)',
            }}
          />
        </div>

        <div className="relative z-10 flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
          <div className="max-w-xl space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold backdrop-blur-sm"
                style={{
                  backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
                  borderColor:
                    'color-mix(in oklab, var(--token-semantic-colors-interaction-primary-default) 28%, var(--token-semantic-colors-border-subtle))',
                  color: 'var(--token-semantic-colors-interaction-primary-default)',
                }}
              >
                <AppIcon name="map-pin" size={12} />
                <span>{selectedCity === 'ALL' ? `${regionMeta.label} · Nearby` : selectedCity}</span>
              </span>
              {favoriteIds.length > 0 ? (
                <button
                  type="button"
                  onClick={() => router.push('/saved')}
                  className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold cursor-pointer hover:opacity-85 backdrop-blur-sm"
                  style={{
                    backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                    borderColor: 'var(--token-semantic-colors-border-default)',
                    color: 'var(--token-semantic-colors-text-secondary)',
                  }}
                >
                  <AppIcon
                    name="heart"
                    size={12}
                    color="var(--token-semantic-colors-feedback-danger)"
                  />
                  <span>Saved ({favoriteIds.length})</span>
                </button>
              ) : null}
            </div>

            <h1
              className="font-extrabold tracking-tight"
              style={{
                fontFamily: 'var(--token-semantic-typography-display-family)',
                fontSize: 'clamp(1.65rem, 1.3rem + 1.45vw, 2.35rem)',
                lineHeight: 'var(--token-primitive-line-height-tight)',
                color: 'var(--token-semantic-colors-text-primary)',
              }}
            >
              Explore Local{' '}
              <span
                className="sm:block"
                style={{
                  color: 'var(--token-semantic-colors-interaction-primary-default)',
                }}
              >
                Venues &amp; Stays
              </span>
            </h1>

            <Typography variant="caption" color="textSecondary" weight="medium">
              Discover curated hosts, compare options side-by-side, and link bookings directly to trips.
            </Typography>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleUseMyLocation}
              className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold backdrop-blur-md transition hover:opacity-90 cursor-pointer"
              style={{
                backgroundColor:
                  'color-mix(in oklab, var(--token-semantic-colors-surface-overlay) 82%, transparent)',
                borderColor: 'var(--token-semantic-colors-border-default)',
                color: 'var(--token-semantic-colors-text-primary)',
              }}
            >
              <AppIcon
                name="navigation"
                size={13}
                color="var(--token-semantic-colors-interaction-primary-default)"
              />
              <span>Near Me</span>
            </button>
            <button
              type="button"
              onClick={() => router.push('/community')}
              className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold backdrop-blur-md transition hover:opacity-90 cursor-pointer"
              style={{
                backgroundColor:
                  'color-mix(in oklab, var(--token-semantic-colors-surface-overlay) 82%, transparent)',
                borderColor: 'var(--token-semantic-colors-border-default)',
                color: 'var(--token-semantic-colors-text-primary)',
              }}
            >
              <AppIcon name="compass" size={13} />
              <span>Blueprints</span>
            </button>
            <button
              type="button"
              onClick={() => router.push('/bookings')}
              className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold backdrop-blur-md transition hover:opacity-90 cursor-pointer"
              style={{
                backgroundColor:
                  'color-mix(in oklab, var(--token-semantic-colors-surface-overlay) 82%, transparent)',
                borderColor: 'var(--token-semantic-colors-border-default)',
                color: 'var(--token-semantic-colors-text-primary)',
              }}
            >
              <AppIcon name="calendar" size={13} />
              <span>Bookings</span>
            </button>
          </div>
        </div>
      </section>

      {/* Search, Dates & Category Filter Dock */}
      <GlassCard
        variant="subtle"
        padding="md"
        style={{
          borderColor: 'var(--token-semantic-colors-border-subtle)',
        }}
      >
        <div className="space-y-3.5">
          {/* Row 1: Search + Mobile Planning Toggle + City & Sort */}
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-12 md:items-center">
            <div className="flex items-center gap-2 md:col-span-6">
              <div className="flex-1 min-w-0">
                <Input
                  placeholder="Search stays, restaurants, tours, or cities..."
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  leftIcon={<AppIcon name="search" size={16} />}
                />
              </div>
              <button
                type="button"
                onClick={() => setShowPlanningFilters((prev) => !prev)}
                aria-expanded={showPlanningFilters}
                aria-label="Toggle trip planning dates and split filters"
                className="inline-flex shrink-0 items-center justify-center rounded-xl border sm:hidden cursor-pointer"
                style={{
                  width: 'var(--token-semantic-sizes-touch-target-min)',
                  height: 'var(--token-semantic-sizes-touch-target-min)',
                  borderColor: showPlanningFilters
                    ? 'var(--token-semantic-colors-interaction-primary-default)'
                    : 'var(--token-component-colors-input-border)',
                  backgroundColor: showPlanningFilters
                    ? 'var(--token-semantic-colors-interaction-primary-soft)'
                    : 'var(--token-component-colors-input-background)',
                  color: showPlanningFilters
                    ? 'var(--token-semantic-colors-interaction-primary-default)'
                    : 'var(--token-semantic-colors-text-secondary)',
                }}
              >
                <AppIcon name="sliders" size={16} />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 md:col-span-6">
              <select
                aria-label="Filter by city"
                value={selectedCity}
                onChange={(e) => setSelectedCity(e.target.value)}
                className="w-full px-3 py-2 text-xs sm:text-sm font-medium focus:outline-none"
                style={SHARED_SELECT_STYLE}
              >
                {destinations.map((city) => (
                  <option key={city} value={city}>
                    {city === 'ALL' ? 'Nearby Venues' : city}
                  </option>
                ))}
              </select>

              <select
                aria-label="Sort venues"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="w-full px-3 py-2 text-xs sm:text-sm font-medium focus:outline-none"
                style={SHARED_SELECT_STYLE}
              >
                <option value="recommended">Recommended</option>
                <option value="distance">Nearest Distance</option>
                <option value="rating">Highest Rated</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
              </select>
            </div>
          </div>

          {/* Row 2: Dates, Travelers & Group Split (uniform height + tokens) */}
          <div
            className={`${showPlanningFilters ? 'grid' : 'hidden sm:grid'} grid-cols-1 gap-3 rounded-xl border p-3 sm:grid-cols-2 xl:grid-cols-4`}
            style={{
              borderColor: 'var(--token-semantic-colors-border-subtle)',
              backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
            }}
          >
            <Input
              label="Check-in"
              type="date"
              value={checkInDate}
              onChangeText={setCheckInDate}
            />
            <Input
              label="Check-out"
              type="date"
              value={checkOutDate}
              onChangeText={setCheckOutDate}
            />
            <Input
              label="Travelers"
              type="number"
              min="1"
              value={guestsCount}
              onChangeText={setGuestsCount}
            />
            <div className="flex flex-col w-full" style={{ gap: 'var(--token-primitive-spacing-1-5)' }}>
              <label
                htmlFor="discover-split-size"
                className="text-sm font-semibold"
                style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
              >
                Plan for Trip (Split)
              </label>
              <select
                id="discover-split-size"
                value={String(groupSplitSize)}
                onChange={(e) =>
                  setGroupSplitSize(Math.max(1, Number.parseInt(e.target.value, 10) || 1))
                }
                className="w-full px-3 text-sm focus:outline-none"
                style={SHARED_SELECT_STYLE}
              >
                <option value="1">Total Rate (1x)</option>
                <option value="2">Split by 2</option>
                <option value="4">Split by 4</option>
                <option value="6">Split by 6</option>
                <option value="8">Split by 8</option>
              </select>
            </div>
          </div>

          {/* Row 3a: Mobile Circular Icon Category Bar */}
          <div className="sm:hidden space-y-2.5">
            <div
              role="tablist"
              aria-label="Venue categories"
              className="flex items-start gap-3 overflow-x-auto pb-1 scrollbar-none"
            >
              {categoryTabs.map((tab) => {
                const isActive = category === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setCategory(tab.key)}
                    className="flex flex-col items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <span
                      className="inline-flex h-11 w-11 items-center justify-center rounded-full border transition-all"
                      style={{
                        backgroundColor: isActive
                          ? 'var(--token-semantic-colors-interaction-primary-soft)'
                          : 'var(--token-semantic-colors-surface-raised)',
                        borderColor: isActive
                          ? 'var(--token-semantic-colors-interaction-primary-default)'
                          : 'var(--token-semantic-colors-border-subtle)',
                        color: isActive
                          ? 'var(--token-semantic-colors-interaction-primary-default)'
                          : 'var(--token-semantic-colors-text-secondary)',
                        boxShadow: isActive
                          ? '0 0 14px color-mix(in oklab, var(--token-semantic-colors-interaction-primary-default) 28%, transparent)'
                          : 'none',
                      }}
                    >
                      <AppIcon name={tab.icon} size={18} />
                    </span>
                    <span
                      className="max-w-[66px] truncate text-[11px] font-semibold"
                      style={{
                        color: isActive
                          ? 'var(--token-semantic-colors-interaction-primary-default)'
                          : 'var(--token-semantic-colors-text-secondary)',
                      }}
                    >
                      {tab.label}
                    </span>
                  </button>
                );
              })}

              {/* Quick Verified filter tile in the mobile strip */}
              <button
                type="button"
                role="switch"
                aria-checked={verifiedOnly}
                onClick={() => setVerifiedOnly((v) => !v)}
                className="flex flex-col items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <span
                  className="inline-flex h-11 w-11 items-center justify-center rounded-full border transition-all"
                  style={{
                    backgroundColor: verifiedOnly
                      ? 'var(--token-semantic-colors-interaction-primary-soft)'
                      : 'var(--token-semantic-colors-surface-raised)',
                    borderColor: verifiedOnly
                      ? 'var(--token-semantic-colors-interaction-primary-default)'
                      : 'var(--token-semantic-colors-border-subtle)',
                    color: verifiedOnly
                      ? 'var(--token-semantic-colors-interaction-primary-default)'
                      : 'var(--token-semantic-colors-text-secondary)',
                  }}
                >
                  <AppIcon name="shield-check" size={18} />
                </span>
                <span
                  className="max-w-[66px] truncate text-[11px] font-semibold"
                  style={{
                    color: verifiedOnly
                      ? 'var(--token-semantic-colors-interaction-primary-default)'
                      : 'var(--token-semantic-colors-text-secondary)',
                  }}
                >
                  Verified
                </span>
              </button>
            </div>
          </div>

          {/* Row 3b: Desktop / Tablet Discrete Category Pills + Verified Toggle */}
          <div className="hidden sm:grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2.5">
            <div className="relative flex min-w-0 items-center gap-1.5">
              <div
                ref={desktopTabsRef}
                role="tablist"
                aria-label="Venue categories"
                className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto py-0.5 pr-4 scrollbar-none"
              >
                {categoryTabs.map((tab) => {
                  const isActive = category === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setCategory(tab.key)}
                      className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer"
                      style={{
                        backgroundColor: isActive
                          ? 'var(--token-semantic-colors-interaction-primary-default)'
                          : 'var(--token-semantic-colors-surface-raised)',
                        borderColor: isActive
                          ? 'var(--token-semantic-colors-interaction-primary-default)'
                          : 'var(--token-semantic-colors-border-subtle)',
                        color: isActive
                          ? 'var(--token-semantic-colors-interaction-on-primary)'
                          : 'var(--token-semantic-colors-text-secondary)',
                        boxShadow: isActive
                          ? '0 4px 14px color-mix(in oklab, var(--token-semantic-colors-interaction-primary-default) 32%, transparent)'
                          : 'none',
                      }}
                    >
                      <AppIcon name={tab.icon} size={13} />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {categoryTabs.length > 6 ? (
                <div className="hidden md:flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    aria-label="Scroll categories left"
                    onClick={() => scrollDesktopCategories(-1)}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-full border cursor-pointer hover:opacity-80"
                    style={{
                      backgroundColor: 'var(--token-semantic-colors-surface-raised)',
                      borderColor: 'var(--token-semantic-colors-border-subtle)',
                      color: 'var(--token-semantic-colors-text-secondary)',
                    }}
                  >
                    <AppIcon name="chevron-left" size={14} />
                  </button>
                  <button
                    type="button"
                    aria-label="Scroll categories right"
                    onClick={() => scrollDesktopCategories(1)}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-full border cursor-pointer hover:opacity-80"
                    style={{
                      backgroundColor: 'var(--token-semantic-colors-surface-raised)',
                      borderColor: 'var(--token-semantic-colors-border-subtle)',
                      color: 'var(--token-semantic-colors-text-secondary)',
                    }}
                  >
                    <AppIcon name="chevron-right" size={14} />
                  </button>
                </div>
              ) : null}
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={verifiedOnly}
              onClick={() => setVerifiedOnly((v) => !v)}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer"
              style={{
                backgroundColor: verifiedOnly
                  ? 'var(--token-semantic-colors-interaction-primary-default)'
                  : 'var(--token-semantic-colors-surface-raised)',
                borderColor: verifiedOnly
                  ? 'var(--token-semantic-colors-interaction-primary-default)'
                  : 'var(--token-semantic-colors-border-default)',
                color: verifiedOnly
                  ? 'var(--token-semantic-colors-interaction-on-primary)'
                  : 'var(--token-semantic-colors-text-primary)',
              }}
            >
              <AppIcon name="shield-check" size={14} />
              <span>Verified Only</span>
            </button>
          </div>
        </div>
      </GlassCard>

      {compareIds.length > 0 && (
        <GlassCard variant="subtle" padding="sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Typography variant="bodySm" weight="semibold" color="textPrimary">
              {compareIds.length} venue{compareIds.length === 1 ? '' : 's'} selected to compare
            </Typography>
            <div className="flex gap-2">
              <Button variant="ghost" size="sm" onClick={() => setCompareIds([])}>
                Clear
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() =>
                  router.push(`/compare?ids=${encodeURIComponent(compareIds.join(','))}`)
                }
              >
                Compare Now
              </Button>
            </div>
          </div>
        </GlassCard>
      )}

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Skeleton height={270} />
          <Skeleton height={270} />
          <Skeleton height={270} />
        </div>
      ) : nearbyError && activeSource.length === 0 ? (
        <RetryErrorState
          title="Unable to Load Venues"
          message="Could not connect to the marketplace discovery feed."
          onRetry={() => void refetchNearby()}
        />
      ) : filteredBusinesses.length === 0 ? (
        <GlassCard
          variant="subtle"
          padding="lg"
          className="relative overflow-hidden py-7 text-center sm:py-10"
          style={{
            borderColor:
              'color-mix(in oklab, var(--token-semantic-colors-interaction-primary-default) 22%, var(--token-semantic-colors-border-subtle))',
          }}
        >
          <BalanceGlobeArtwork className="opacity-70" />

          <div className="relative z-10 mx-auto flex max-w-md flex-col items-center gap-3">
            <div
              aria-hidden="true"
              className="inline-flex h-12 w-12 items-center justify-center rounded-full sm:h-16 sm:w-16"
              style={{
                backgroundColor:
                  'color-mix(in oklab, var(--token-semantic-colors-interaction-primary-default) 10%, transparent)',
              }}
            >
              <span
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border sm:h-11 sm:w-11"
                style={{
                  backgroundColor:
                    'color-mix(in oklab, var(--token-semantic-colors-interaction-primary-default) 18%, transparent)',
                  borderColor:
                    'color-mix(in oklab, var(--token-semantic-colors-interaction-primary-default) 40%, transparent)',
                  color: 'var(--token-semantic-colors-interaction-primary-default)',
                }}
              >
                <AppIcon name="map-pin" size={19} />
              </span>
            </div>

            <div className="space-y-1">
              <Typography variant="h3" weight="bold" color="textPrimary">
                No Matching Venues
              </Typography>
              <Typography variant="bodySm" color="textSecondary">
                Try adjusting your category filter, city selection, or search query.
              </Typography>
            </div>

            <button
              type="button"
              onClick={() => {
                if (hasActiveFilters) {
                  clearAllFilters();
                } else {
                  void (selectedCity === 'ALL' ? refetchNearby() : refetchCity());
                }
              }}
              className="inline-flex scroll-mb-40 items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold transition hover:opacity-90 cursor-pointer"
              style={{
                backgroundColor:
                  'color-mix(in oklab, var(--token-semantic-colors-interaction-primary-default) 10%, var(--token-semantic-colors-surface-raised))',
                borderColor: 'var(--token-semantic-colors-interaction-primary-default)',
                color: 'var(--token-semantic-colors-interaction-primary-default)',
              }}
            >
              <AppIcon name={hasActiveFilters ? 'search' : 'compass'} size={14} />
              <span>{hasActiveFilters ? 'Clear Filters' : 'Refresh Nearby'}</span>
            </button>
          </div>
        </GlassCard>
      ) : (
        <section className="space-y-4">
          {/* Curated Getaway Spotlight Strip */}
          <div
            className="relative overflow-hidden border px-4 py-4 sm:px-5"
            style={{
              borderRadius: 'var(--token-semantic-radii-card)',
              backgroundColor: 'var(--token-semantic-colors-surface-raised)',
              borderColor: 'var(--token-semantic-colors-border-subtle)',
            }}
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-0 w-[62%] overflow-hidden"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={CURATED_TRAVEL_COVERS.beach[0]}
                alt=""
                className="h-full w-full object-cover opacity-45 sm:opacity-65"
              />
              <div
                className="absolute inset-0"
                style={{
                  background:
                    'linear-gradient(to right, var(--token-semantic-colors-surface-raised) 8%, color-mix(in oklab, var(--token-semantic-colors-surface-raised) 65%, transparent) 55%, transparent 100%)',
                }}
              />
            </div>

            <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5 max-w-md">
                <Typography variant="subtitle" weight="bold" color="textPrimary">
                  Your Next Getaway Awaits
                </Typography>
                <Typography variant="caption" color="textSecondary">
                  Handpicked stays &amp; group experiences ready to split with your crew.
                </Typography>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => router.push('/community')}
                rightIcon={<AppIcon name="arrow-right" size={14} />}
                style={{ borderRadius: 'var(--token-semantic-radii-pill)' }}
              >
                Explore Now
              </Button>
            </div>
          </div>

          {eligibleCampaigns.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <Badge variant="info" size="sm" label="Sponsored" />
                <Typography variant="subtitle" weight="bold" color="textPrimary">
                  Featured Partner Promotions
                </Typography>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {eligibleCampaigns.slice(0, 3).map((camp, idx) => {
                  const campaignId = String(camp._id || camp.id || camp.campaignId || idx);
                  const bizId = String(camp.businessId || '');
                  const title = String(camp.title || camp.headline || camp.businessName || 'Featured Partner');
                  const subtitle = String(camp.tagline || camp.description || camp.city || 'Limited-time travel offer');
                  return (
                    <GlassCard
                      key={campaignId}
                      variant="subtle"
                      padding="md"
                      className="flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <Typography variant="bodySm" weight="bold" color="textPrimary" truncate>
                          {title}
                        </Typography>
                        <Typography variant="caption" color="textSecondary" truncate>
                          {subtitle}
                        </Typography>
                      </div>
                      {bizId ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            recordAdEvent.mutate({
                              campaignId,
                              type: 'click',
                              meta: { businessId: bizId, placement: 'discovery_page' },
                            });
                            router.push(buildBusinessUrl(bizId));
                          }}
                        >
                          View
                        </Button>
                      ) : null}
                    </GlassCard>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="h-4 w-1 rounded-full"
                style={{
                  backgroundColor:
                    'var(--token-semantic-colors-interaction-primary-default)',
                }}
              />
              <Typography variant="title" weight="bold" color="textPrimary">
                Popular Venues
              </Typography>
              <Badge variant="neutral" size="sm" label={String(filteredBusinesses.length)} />
            </div>
            <button
              type="button"
              onClick={() => router.push('/saved')}
              className="inline-flex items-center gap-1 text-xs font-semibold cursor-pointer hover:opacity-80"
              style={{ color: 'var(--token-semantic-colors-text-link)' }}
            >
              <span>See All</span>
              <AppIcon name="arrow-right" size={14} />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredBusinesses.map((biz) => {
              const isSaved = favoriteIds.includes(biz.id);
              const isCompared = compareIds.includes(biz.id);
              const startingMinor =
                biz.services?.[0]?.basePriceMinor ?? biz.services?.[0]?.priceMinor ?? biz.priceMinor;
              const startingCurrency =
                biz.services?.[0]?.currency || biz.currency || regionMeta.currency || 'INR';
              const computedDistance =
                biz.distanceKm ??
                computeHaversineKm(coords.lat, coords.lng, biz.latitude, biz.longitude);
              const coverUrl =
                biz.coverImageUrl ||
                biz.media?.find((m) => m.isCover || m.mediaType === 'cover')?.url ||
                getTripCoverImage({ title: `${biz.businessName} ${biz.category} ${biz.city}` });

              return (
                <GlassCard
                  key={biz.id}
                  variant="medium"
                  padding="none"
                  className="flex flex-col justify-between overflow-hidden"
                >
                  <div>
                    <div
                      className="relative aspect-[16/10] w-full overflow-hidden"
                      style={{
                        backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                      }}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={coverUrl}
                        alt={biz.businessName}
                        className="h-full w-full object-cover"
                      />
                      <div
                        aria-hidden="true"
                        className="absolute inset-0"
                        style={{
                          background:
                            'linear-gradient(to top, var(--token-domain-colors-trip-cover-overlay-strong), transparent 60%)',
                        }}
                      />

                      <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {biz.verificationStatus === 'VERIFIED' ? (
                            <Badge variant="verified" size="sm" label="Verified" />
                          ) : (
                            <Badge
                              variant="neutral"
                              size="sm"
                              label={String(biz.category || 'VENUE').toUpperCase()}
                            />
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => toggleFavorite(biz.id)}
                          aria-label={isSaved ? 'Remove from saved' : 'Save venue'}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-full border backdrop-blur-md cursor-pointer"
                          style={{
                            backgroundColor:
                              'color-mix(in oklab, var(--token-semantic-colors-surface-fixed-dark) 65%, transparent)',
                            borderColor: 'var(--token-semantic-colors-border-subtle)',
                            color: isSaved
                              ? 'var(--token-semantic-colors-feedback-danger)'
                              : 'var(--token-semantic-colors-text-on-fixed-dark)',
                          }}
                        >
                          <AppIcon name="heart" size={15} />
                        </button>
                      </div>

                      {typeof biz.rating === 'number' && biz.rating > 0 ? (
                        <div className="absolute bottom-2.5 left-3">
                          <span
                            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold backdrop-blur-md"
                            style={{
                              backgroundColor:
                                'color-mix(in oklab, var(--token-semantic-colors-surface-fixed-dark) 75%, transparent)',
                              color: 'var(--token-semantic-colors-text-on-fixed-dark)',
                            }}
                          >
                            <AppIcon
                              name="star"
                              size={12}
                              color="var(--token-semantic-colors-interaction-primary-default)"
                            />
                            <span>{biz.rating.toFixed(1)}</span>
                            {typeof biz.reviewCount === 'number' && biz.reviewCount > 0 ? (
                              <span className="opacity-80">({biz.reviewCount})</span>
                            ) : null}
                          </span>
                        </div>
                      ) : null}
                    </div>

                    <button
                      type="button"
                      onClick={() => router.push(buildBusinessUrl(biz.id))}
                      className="block w-full p-3.5 text-left cursor-pointer space-y-1.5"
                    >
                      <Typography variant="subtitle" weight="bold" color="textPrimary" truncate>
                        {biz.businessName}
                      </Typography>
                      <div className="flex items-center gap-1.5 min-w-0">
                        <AppIcon
                          name="map-pin"
                          size={13}
                          color="var(--token-semantic-colors-interaction-primary-default)"
                          className="shrink-0"
                        />
                        <Typography variant="caption" color="textSecondary" truncate>
                          {biz.city}, {biz.country}
                          {typeof computedDistance === 'number'
                            ? ` · ${computedDistance.toFixed(1)} km`
                            : ''}
                        </Typography>
                      </div>
                      {biz.description ? (
                        <Typography variant="caption" color="textTertiary" className="line-clamp-2">
                          {biz.description}
                        </Typography>
                      ) : null}
                    </button>
                  </div>

                  <div
                    className="flex flex-wrap items-center justify-between gap-2 border-t px-3.5 py-2.5"
                    style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                  >
                    <div className="tabular-nums min-w-0">
                      {typeof startingMinor === 'number' && startingMinor > 0 ? (
                        <>
                          <Typography variant="bodySm" weight="bold" color="textPrimary" truncate>
                            {formatCurrency(startingMinor / 100, startingCurrency)}
                          </Typography>
                          {groupSplitSize > 1 ? (
                            <Typography variant="caption" color="textSecondary" truncate>
                              ~{formatCurrency(startingMinor / 100 / groupSplitSize, startingCurrency)} / person
                            </Typography>
                          ) : null}
                        </>
                      ) : (
                        <Typography variant="caption" color="textSecondary">
                          Request quote
                        </Typography>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        size="sm"
                        variant={isCompared ? 'primary' : 'outline'}
                        onClick={() => handleToggleCompare(biz.id)}
                        style={{ borderRadius: 'var(--token-semantic-radii-pill)' }}
                      >
                        {isCompared ? 'Compared' : 'Compare'}
                      </Button>
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => router.push(buildBusinessUrl(biz.id))}
                        rightIcon={<AppIcon name="arrow-right" size={13} />}
                        style={{ borderRadius: 'var(--token-semantic-radii-pill)' }}
                      >
                        View Details
                      </Button>
                    </div>
                  </div>
                </GlassCard>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
