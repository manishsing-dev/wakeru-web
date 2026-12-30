'use client';

import React, { useMemo, useState } from 'react';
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
import { listingStartingRate, sortListingsByRate, parseDiscoveryPriceRange, matchesDiscoveryPriceRange } from '@/lib/discoveryRate';
import { bookingQuoteExponent } from '@/lib/bookingCheckoutReview';
import { matchesDiscoveryCategory, matchesDiscoveryCity, matchesDiscoveryText, verifiedDiscoveryListing, discoveryRating, discoveryDistance } from '@/lib/discoveryFilters';
import { CURATED_TRAVEL_COVERS, getTripCoverImage } from '@/lib/tripImage';
import { getRegionMeta, useRegionStore, type MarketplaceRegionCode } from '@/stores/region.store';
import { useWishlistStore } from '@/stores/wishlist.store';
import type { Business } from '@/types/local.types';
import { BalanceGlobeArtwork } from '@/components/dashboard/DashboardArtwork';
import { BackgroundPattern } from '@/components/background-patterns';
import { FilterBar } from '@/design-system/components/FilterBar';
import { AppIcon, type AppIconName } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
import { GlassCard, useCardSurfaceClass } from '@/design-system/components/GlassCard';
import { Input } from '@/design-system/components/Input';
import { Typography } from '@/design-system/components/Typography';

type CategoryFilter = string;
type SortOption = 'recommended' | 'distance' | 'rating' | 'price_asc' | 'price_desc';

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
  const heroSurfaceClass = useCardSurfaceClass();
  const router = useRouter();
  const { tMaster } = useTranslation();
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
  const [minimumRating, setMinimumRating] = useState('all');
  const [priceDraft, setPriceDraft] = useState({ region: regionCode, currency: '', min: '', max: '' });
  const currentPriceDraft = priceDraft.region === regionCode ? priceDraft : { region: regionCode, currency: '', min: '', max: '' };
  const { currency: priceCurrency, min: minPrice, max: maxPrice } = currentPriceDraft;
  const priceRange = useMemo(() => parseDiscoveryPriceRange(priceCurrency, minPrice, maxPrice), [priceCurrency, minPrice, maxPrice]);
  const priceSummary = priceRange.status === 'active' ? (() => {
    const exponent = bookingQuoteExponent(priceRange.currency)!;
    const formatMinor = (value:number) => formatCurrency(value / (10 ** exponent), priceRange.currency);
    if (priceRange.minMinor !== null && priceRange.maxMinor !== null) return formatMinor(priceRange.minMinor) + ' – ' + formatMinor(priceRange.maxMinor);
    if (priceRange.minMinor !== null) return 'From ' + formatMinor(priceRange.minMinor);
    if (priceRange.maxMinor !== null) return 'Up to ' + formatMinor(priceRange.maxMinor);
    return 'Any starting price';
  })() : '';
  const clearPriceRange = () => setPriceDraft({ region: regionCode, currency: '', min: '', max: '' });
  const changePriceBound = (bound: 'min' | 'max', value: string) =>
    setPriceDraft(prev => {
      const current = prev.region === regionCode ? prev : { region: regionCode, currency: '', min: '', max: '' };
      return { ...current, [bound]: value, currency: current.currency || (value.trim() ? regionMeta.currency : '') };
    });
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [checkInDate, setCheckInDate] = useState('');
  const [checkOutDate, setCheckOutDate] = useState('');
  const [guestsCount, setGuestsCount] = useState('2');
  const [groupSplitSize, setGroupSplitSize] = useState(1);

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
      (item) => !item.regionCode || (typeof item.regionCode === 'string' && item.regionCode.toUpperCase() === regionCode),
    );
    return regional;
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
    isError: cityError,
    refetch: refetchCity,
  } = useDestinationBusinesses(
    selectedCity === 'ALL' ? undefined : selectedCity,
    selectedDestCountry,
    category === 'ALL' ? undefined : category,
  );

  const destinations = useMemo(() => {
    const options = new Map<string,{value:string;label:string}>();
    for(const record of destinationRecords){
      const value=(record.city || record.name || '').trim();
      if(value&&!options.has(value.toLowerCase()))options.set(value.toLowerCase(),{value,label:tMaster(record,value)});
    }
    return [{value:'ALL',label:'Nearby Venues'},...options.values()];
  }, [destinationRecords, tMaster]);

  const activeSource = selectedCity === 'ALL' ? nearbyBusinesses : cityBusinesses;
  const activeError = selectedCity === 'ALL' ? nearbyError : cityError;
  const priceCurrencies = useMemo(() => Array.from(new Set([
    regionMeta.currency, priceCurrency, ...activeSource.map(b => listingStartingRate(b)?.currency ?? ''),
  ].filter(code => bookingQuoteExponent(code) !== null))).sort(), [activeSource, regionMeta.currency, priceCurrency]);
  const retryCurrent = selectedCity === 'ALL' ? refetchNearby : refetchCity;
  const isLoading =
    (selectedCity === 'ALL' ? loadingNearby : loadingCity) && activeSource.length === 0;

  const filteredBusinesses = useMemo<Business[]>(() => {
    const list = activeSource.filter((business) => {
      if (!matchesDiscoveryCategory(business,category) || !matchesDiscoveryCity(business,selectedCity)) return false;
      if (verifiedOnly && !verifiedDiscoveryListing(business)) return false;
      const rating=discoveryRating(business);
      if(minimumRating!=='all'&&(rating===null||rating<Number(minimumRating)))return false;
      return matchesDiscoveryPriceRange(business,priceRange)&&matchesDiscoveryText(business,searchQuery);
    });
    const sorted = [...list];
    if (sortBy === 'distance' && selectedCity === 'ALL') {
      sorted.sort((a,b)=>(discoveryDistance(a,coords)??Number.MAX_SAFE_INTEGER)-(discoveryDistance(b,coords)??Number.MAX_SAFE_INTEGER));
    } else if (sortBy === 'rating') {
      sorted.sort((a,b)=>(discoveryRating(b)??0)-(discoveryRating(a)??0));
    } else if (sortBy === 'price_asc' || sortBy === 'price_desc') {
      return sortListingsByRate(sorted,sortBy==='price_asc');
    }
    return sorted;
  }, [activeSource, category, selectedCity, verifiedOnly, minimumRating, searchQuery, sortBy, coords, priceRange]);

  const hasActiveFilters = Boolean(
    searchQuery.trim() || category !== 'ALL' || selectedCity !== 'ALL' || verifiedOnly || minimumRating !== 'all' || priceRange.status !== 'inactive',
  );

  const clearAllFilters = () => {
    setSearchQuery('');
    setCategory('ALL');
    setSelectedCity('ALL');
    setVerifiedOnly(false);
    setMinimumRating('all');
    setCheckInDate('');
    setCheckOutDate('');
    setGuestsCount('2');
    setGroupSplitSize(1);
    setSortBy('recommended');
    clearPriceRange();
  };

  const exactGuestCount=/^\d+$/.test(guestsCount)&&Number.isSafeInteger(Number(guestsCount))&&Number(guestsCount)>=1&&Number(guestsCount)<=1000;
  const datesValid=!checkOutDate||Boolean(checkInDate&&checkOutDate>checkInDate);
  const buildBusinessUrl = (bizId: string) => {
    const qp = new URLSearchParams();
    if (checkInDate && datesValid) qp.set('checkIn', checkInDate);
    if (checkOutDate && datesValid) qp.set('checkOut', checkOutDate);
    if (exactGuestCount && guestsCount !== '2') qp.set('guests', guestsCount);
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

  const heroCoverUrl =
    selectedCity !== 'ALL'
      ? getTripCoverImage({ title: selectedCity })
      : CURATED_TRAVEL_COVERS.beach[1];

  return (
    <div className="w-full min-w-0 space-y-4 sm:space-y-5">
      {/* Atmospheric Destination Hero Banner */}
      <section
        className={`workspace-page-hero relative isolate overflow-hidden ${heroSurfaceClass}`}
        style={{ borderRadius: 'var(--token-semantic-radii-card)' }}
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

        <div className="workspace-page-hero-body relative z-10">
          <div className="workspace-page-hero-copy">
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
                fontSize: 'var(--workspace-hero-title-size)',
                lineHeight: 'var(--token-primitive-line-height-tight)',
                color: 'var(--token-semantic-colors-text-primary)',
              }}
            >
              Explore Local{' '}
              <span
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

          <div className="workspace-page-hero-actions">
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
        <FilterBar
          searchValue={searchQuery}
          onSearchChange={setSearchQuery}
          searchPlaceholder="Search stays, restaurants, tours, or cities..."
          activeFilterCount={Number(selectedCity !== 'ALL') + Number(category !== 'ALL') + Number(verifiedOnly) + Number(minimumRating !== 'all') + Number(Boolean(checkInDate || checkOutDate)) + Number(guestsCount !== '2') + Number(groupSplitSize !== 1) + Number(priceRange.status !== 'inactive')}
          onResetFilters={() => {
            setSelectedCity('ALL');
            setCategory('ALL');
            setVerifiedOnly(false);
            setMinimumRating('all');
            setSortBy('recommended');
            setCheckInDate('');
            setCheckOutDate('');
            setGuestsCount('2');
            setGroupSplitSize(1);
            clearPriceRange();
          }}
          trailing={
              <select
                aria-label="Sort venues"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="max-w-full px-3 py-2 text-xs sm:text-sm font-medium focus:outline-none"
                style={SHARED_SELECT_STYLE}
              >
                <option value="recommended">Recommended</option>
                <option value="distance" disabled={selectedCity !== 'ALL'}>Nearest Distance</option>
                <option value="rating">Highest Rated</option>
                <option value="price_asc">Price: Low to High (by currency)</option>
                <option value="price_desc">Price: High to Low (by currency)</option>
              </select>
          }
        >
          <label className="flex flex-col gap-1 text-sm font-semibold">
            City
              <select
                aria-label="Filter by city"
                value={selectedCity}
                onChange={(e) => { setSelectedCity(e.target.value); if(e.target.value !== 'ALL' && sortBy === 'distance') setSortBy('recommended'); }}
                className="w-full px-3 py-2 text-xs sm:text-sm font-medium focus:outline-none"
                style={SHARED_SELECT_STYLE}
              >
                {destinations.map((city) => (
                  <option key={city.value} value={city.value}>{city.label}</option>
                ))}
              </select>
          </label>
          <fieldset className="space-y-2 rounded-lg border border-default p-3">
            <legend className="px-1 text-sm font-semibold">Starting price range</legend>
            <label className="flex flex-col gap-1 text-sm font-semibold">
              Price currency
              <select
                aria-label="Price currency"
                value={priceCurrency}
                onChange={event => {
                  const currency=event.target.value;
                  setPriceDraft(prev => currency ? { ...(prev.region === regionCode ? prev : { region: regionCode, min: '', max: '', currency: '' }), currency } : { region: regionCode, currency: '', min: '', max: '' });
                }}
                className="w-full px-3 py-2 text-sm font-medium focus:outline-none"
                style={SHARED_SELECT_STYLE}
              >
                <option value="">All currencies (grouped)</option>
                {priceCurrencies.map(code => <option key={code} value={code}>{code}</option>)}
              </select>
            </label>
            <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2">
              <Input label="Minimum price" inputMode="decimal" value={minPrice} placeholder="No minimum" maxLength={32} onChangeText={value => changePriceBound('min', value)} />
              <Input label="Maximum price" inputMode="decimal" value={maxPrice} placeholder="No maximum" maxLength={32} onChangeText={value => changePriceBound('max', value)} />
            </div>
            <p className="text-xs text-secondary">Filters listed starting unit prices in the selected currency, not final booking totals, across loaded venues. Quote-only or mixed-currency listings are excluded when a price filter is applied.</p>
            {priceRange.status === 'invalid' && <p role="alert" className="text-xs font-semibold text-danger">{priceRange.message} Price range not applied.</p>}
            {priceRange.status !== 'inactive' && <Button size="sm" variant="ghost" type="button" onClick={clearPriceRange}>Clear price range</Button>}
          </fieldset>
          <div className="space-y-2">
            <Typography variant="caption" weight="semibold" color="textSecondary">Venue categories</Typography>
            <div role="group" aria-label="Venue categories" className="flex flex-wrap gap-2">
                {categoryTabs.map((tab) => {
                  const isActive = category === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      aria-pressed={isActive}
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
          <label className="flex flex-col gap-1 text-sm font-semibold">
            Minimum rating
            <select aria-label="Minimum rating" value={minimumRating} onChange={e=>setMinimumRating(e.target.value)} className="w-full px-3 py-2 text-sm" style={SHARED_SELECT_STYLE}>
              <option value="all">Any rating</option>
              <option value="4">4.0 stars and above</option>
              <option value="4.5">4.5 stars and above</option>
            </select>
          </label>
          <div className="space-y-1"><Typography variant="caption" weight="bold" color="textSecondary">Trip preferences</Typography><p className="text-xs text-secondary">Dates and party size are passed to venue details; availability is checked for the selected service, not inferred from listing prices.</p></div>
          <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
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
              min="1" max="1000" step="1"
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
          {(!datesValid || !exactGuestCount) && <p role="alert" className="text-xs" style={{color:'var(--token-semantic-colors-feedback-danger)'}}>Enter valid trip preferences: checkout must follow check-in and group size must be a whole number from 1 to 1000. Invalid preferences are not passed to venue details.</p>}
        </FilterBar>
        {priceRange.status !== 'inactive' && <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs" role="status">
          <span>{priceRange.status === 'invalid' ? 'Price range not applied: ' + priceRange.message : priceRange.currency + ' · ' + priceSummary + ' · Loaded venues with verified starting prices'}</span>
          <Button size="sm" variant="ghost" type="button" onClick={clearPriceRange}>Clear price range</Button>
        </div>}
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
      ) : activeError && activeSource.length === 0 ? (
        <RetryErrorState
          title="Unable to Load Venues"
          message="Could not connect to the marketplace discovery feed."
          onRetry={() => void retryCurrent()}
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
                Try adjusting your price range, category filter, city selection, or search query.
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

          {eligibleCampaigns.length > 0 && priceRange.status !== 'active' && (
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
              const startingRate = listingStartingRate(biz);
              const computedDistance = selectedCity === 'ALL' ? discoveryDistance(biz,coords) ?? undefined : undefined;
              const coverUrl =
                biz.coverImageUrl ||
                biz.media?.find((m) => m.isCover || m.mediaType === 'cover')?.url ||
                getTripCoverImage({ title: `${biz.businessName} ${biz.category} ${biz.city}` });

              return (
                <GlassCard
                  key={biz.id}
                  data-testid="discovery-venue-card"
                  data-venue-id={biz.id}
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
                          {verifiedDiscoveryListing(biz) ? (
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

                      {discoveryRating(biz) !== null ? (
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
                            <span>{discoveryRating(biz)!.toFixed(1)}</span>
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
                      {startingRate !== null ? (
                        <>
                          <Typography variant="bodySm" weight="bold" color="textPrimary" truncate>
                            {formatCurrency(startingRate.major, startingRate.currency)}
                          </Typography>
                          {groupSplitSize > 1 ? (
                            <Typography variant="caption" color="textSecondary" truncate>
                              ~{formatCurrency(startingRate.major / groupSplitSize, startingRate.currency)} / person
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
