'use client';

import React, { Suspense, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  useCompareBusinesses,
  useDestinationBusinesses,
  useMasterDestinations,
} from '@/hooks/useLocal';
import { formatCurrency } from '@/lib/formatters';
import { getRegionMeta, useRegionStore } from '@/stores/region.store';
import { showToast } from '@/stores/toast.store';
import { RouteLoadingView } from '@/components/common/RouteBoundaries';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { EmptyState, Skeleton } from '@/design-system/components/Feedback';
import { Input } from '@/design-system/components/Input';
import { Modal } from '@/design-system/components/Modal';
import { Typography } from '@/design-system/components/Typography';

const MAX_COMPARE_VENUES = 4;

const NUMERIC_STYLE: React.CSSProperties = {
  fontFamily: 'var(--token-semantic-typography-numeric-family)',
  fontVariantNumeric: 'var(--token-semantic-typography-currency-variant)',
};

interface DestEntry {
  city?: string;
  name?: string;
  country?: string;
  regionCode?: string;
}

function formatCategoryLabel(value?: unknown): string {
  const raw = String(value || 'Venue').trim();
  if (!raw) return 'Venue';
  return raw
    .replace(/[_-]+/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function CompareInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlIds = searchParams.get('ids') || '';

  const [idsOverride, setIdsOverride] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');

  const effectiveIds = idsOverride ?? urlIds;

  const regionCode = useRegionStore((s) => s.regionCode);
  const regionMeta = getRegionMeta(regionCode);
  const { data: destinationsRaw } = useMasterDestinations();

  const defaultSuggestTarget = useMemo(() => {
    const raw = destinationsRaw as { destinations?: DestEntry[] } | DestEntry[] | undefined;
    const list = Array.isArray(raw) ? raw : raw?.destinations || [];
    const firstRegional = list.find(
      (d) => !d.regionCode || d.regionCode.toUpperCase() === regionCode,
    );
    return {
      city: firstRegional?.city || firstRegional?.name || undefined,
      country: firstRegional?.country || regionMeta.label,
    };
  }, [destinationsRaw, regionCode, regionMeta.label]);

  const { data: comparedBusinesses = [], isLoading } = useCompareBusinesses(effectiveIds);
  const { data: suggestions = [], isLoading: suggestionsLoading, isError: suggestionsError, refetch: retrySuggestions } = useDestinationBusinesses(
    defaultSuggestTarget.city,
    defaultSuggestTarget.country,
  );

  const idList = useMemo(
    () =>
      Array.from(
        new Set(
          effectiveIds
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        ),
      ).slice(0, MAX_COMPARE_VENUES),
    [effectiveIds],
  );

  const syncIds = (nextIds: string[]) => {
    const joined = nextIds.slice(0, MAX_COMPARE_VENUES).join(',');
    setIdsOverride(joined);
    router.replace(joined ? `/compare?ids=${encodeURIComponent(joined)}` : '/compare');
  };

  const removeBusiness = (removeId: string) => {
    syncIds(idList.filter((id) => id !== removeId));
  };

  const addBusiness = (id: string) => {
    if (idList.includes(id)) return;
    if (idList.length >= MAX_COMPARE_VENUES) {
      showToast.warning(
        'Comparison Full',
        `You can compare up to ${MAX_COMPARE_VENUES} venues at once.`,
      );
      return;
    }
    syncIds([...idList, id]);
  };

  const handleCopyShareLink = async () => {
    if (typeof window === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(window.location.href);
      showToast.success('Link Copied', 'Comparison link copied to clipboard.');
    } catch {
      showToast.warning('Copy Failed', 'Could not copy link from browser.');
    }
  };

  // Enrich venues with computed min price & highlight flags
  const enrichedVenues = useMemo(() => {
    const mapped = comparedBusinesses.map((biz) => {
      const services = biz.services || [];
      const prices = services
        .map((s) => s.basePriceMinor ?? s.priceMinor ?? 0)
        .filter((p) => p > 0);
      const minMinor = prices.length > 0 ? Math.min(...prices) : 0;
      const currency =
        biz.currency || services[0]?.currency || regionMeta.currency;
      const ratingNum =
        typeof biz.rating === 'number' && biz.rating > 0 ? biz.rating : 0;

      const sampleServices = services
        .map((s) => {
          const rec = s as { serviceName?: string; name?: string };
          return (rec.serviceName || rec.name || '').trim();
        })
        .filter(Boolean)
        .slice(0, 2);

      return {
        biz,
        minMinor,
        currency,
        ratingNum,
        servicesCount: services.length,
        sampleServices,
      };
    });

    const positivePrices = mapped.map((m) => m.minMinor).filter((p) => p > 0);
    const lowestPriceMinor =
      mapped.length > 1 && positivePrices.length > 1
        ? Math.min(...positivePrices)
        : null;

    const positiveRatings = mapped.map((m) => m.ratingNum).filter((r) => r > 0);
    const highestRating =
      mapped.length > 1 && positiveRatings.length > 1
        ? Math.max(...positiveRatings)
        : null;

    return mapped.map((item) => ({
      ...item,
      isBestPrice:
        lowestPriceMinor !== null &&
        item.minMinor > 0 &&
        item.minMinor === lowestPriceMinor,
      isTopRated:
        highestRating !== null &&
        item.ratingNum > 0 &&
        item.ratingNum === highestRating,
    }));
  }, [comparedBusinesses, regionMeta.currency]);

  const availableSuggestions = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    return suggestions.filter((b) => {
      if (idList.includes(b.id)) return false;
      if (!q) return true;
      const name = (b.businessName || '').toLowerCase();
      const city = (b.city || '').toLowerCase();
      const cat = String((b as { category?: string }).category || '').toLowerCase();
      return name.includes(q) || city.includes(q) || cat.includes(q);
    });
  }, [suggestions, idList, pickerSearch]);

  const remainingSlots = Math.max(0, MAX_COMPARE_VENUES - enrichedVenues.length);

  return (
    <div className="workspace-page space-y-5">
      {/* Top Header */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={() => router.back()}
            leftIcon={<AppIcon name="arrow-left" size={16} />}
          >
            Back
          </Button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Typography variant="h2" weight="bold" color="textPrimary" truncate>
                Compare Venues
              </Typography>
              <Badge variant="neutral" size="sm">
                {enrichedVenues.length} / {MAX_COMPARE_VENUES} selected
              </Badge>
            </div>
            <Typography variant="caption" color="textSecondary" truncate>
              Side-by-side comparison across ratings, starting prices, verification, and services.
            </Typography>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {enrichedVenues.length > 0 ? (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void handleCopyShareLink()}
                leftIcon={<AppIcon name="share-2" size={14} />}
              >
                Share
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => syncIds([])}
              >
                Clear All
              </Button>
            </>
          ) : null}
          {remainingSlots > 0 && Boolean(defaultSuggestTarget.city) ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setPickerSearch('');
                setPickerOpen(true);
              }}
              leftIcon={<AppIcon name="plus" size={14} />}
            >
              Add Venue
            </Button>
          ) : null}
          <Button
            variant="primary"
            size="sm"
            onClick={() => router.push('/discover')}
            leftIcon={<AppIcon name="compass" size={14} />}
          >
            Browse Explore
          </Button>
        </div>
      </header>

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Skeleton height={300} />
          <Skeleton height={300} />
          <Skeleton height={300} />
        </div>
      ) : enrichedVenues.length === 0 ? (
        <div className="space-y-5">
          <Card variant="outlined" padding="lg">
            <EmptyState
              icon="columns"
              title="No Venues Selected"
              description="Pick up to 4 venues from Explore or quick-add suggested spots below to compare side-by-side."
              actionLabel="Go to Explore"
              onAction={() => router.push('/discover')}
            />
          </Card>

          {suggestions.length > 0 ? (
            <Card variant="outlined" padding="md" className="space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <Typography variant="h3" weight="bold" color="textPrimary">
                    Quick Add Venues · {defaultSuggestTarget.city || regionMeta.label}
                  </Typography>
                  <Typography variant="caption" color="textSecondary">
                    Select 2 or more venues to start comparing prices and ratings.
                  </Typography>
                </div>
                <Badge variant="neutral" size="sm">
                  {suggestions.length} available
                </Badge>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {suggestions.slice(0, 6).map((b) => {
                  const cat = (b as { category?: string }).category;
                  const rating = (b as { rating?: number }).rating;
                  return (
                    <div
                      key={b.id}
                      className="flex items-center justify-between gap-3 border p-3.5 transition-colors hover:bg-surface-muted"
                      style={{
                        borderRadius: 'var(--token-semantic-radii-control)',
                        borderColor: 'var(--token-semantic-colors-border-subtle)',
                        backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                      }}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <Typography variant="bodySm" weight="bold" color="textPrimary" truncate>
                          {b.businessName}
                        </Typography>
                        <div
                          className="flex flex-wrap items-center gap-2 text-xs"
                          style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                        >
                          <span>{b.city}</span>
                          {cat ? <span>· {formatCategoryLabel(cat)}</span> : null}
                          {typeof rating === 'number' && rating > 0 ? (
                            <span className="font-semibold tabular-nums">
                              · ★ {rating.toFixed(1)}
                            </span>
                          ) : null}
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => addBusiness(b.id)}
                        leftIcon={<AppIcon name="plus" size={13} />}
                      >
                        Compare
                      </Button>
                    </div>
                  );
                })}
              </div>
            </Card>
          ) : null}
        </div>
      ) : (
        <>
          {/* DESKTOP: Structured Side-by-Side Comparison Matrix */}
          <section
            aria-label="Side-by-side venue comparison table"
            className="hidden overflow-hidden border lg:block"
            style={{
              borderRadius: 'var(--token-semantic-radii-card)',
              borderColor: 'var(--token-semantic-colors-border-subtle)',
              backgroundColor: 'var(--token-semantic-colors-surface-raised)',
              boxShadow: 'var(--token-semantic-shadows-card)',
            }}
          >
            <div className="overflow-x-auto">
              <table className="w-full table-fixed border-collapse text-left">
                <thead>
                  <tr
                    className="border-b"
                    style={{
                      borderColor: 'var(--token-semantic-colors-border-subtle)',
                      backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                    }}
                  >
                    <th
                      scope="col"
                      className="w-44 px-5 py-4 align-bottom font-mono font-bold uppercase"
                      style={{
                        color: 'var(--token-semantic-colors-text-tertiary)',
                        fontSize: 'var(--token-semantic-typography-overline-size)',
                        letterSpacing: 'var(--token-primitive-letter-spacing-label)',
                      }}
                    >
                      Criteria
                    </th>

                    {enrichedVenues.map(({ biz, isBestPrice, isTopRated }) => (
                      <th
                        key={biz.id}
                        scope="col"
                        className="border-l px-4 py-4 align-top"
                        style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                      >
                        <div className="space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {isTopRated ? (
                                <Badge variant="success" size="sm">
                                  Top Rated
                                </Badge>
                              ) : null}
                              {isBestPrice ? (
                                <Badge variant="info" size="sm">
                                  Best Price
                                </Badge>
                              ) : null}
                              {!isTopRated && !isBestPrice ? (
                                <Badge variant="neutral" size="sm">
                                  {formatCategoryLabel(biz.category)}
                                </Badge>
                              ) : null}
                            </div>

                            <button
                              type="button"
                              onClick={() => removeBusiness(biz.id)}
                              aria-label={`Remove ${biz.businessName} from comparison`}
                              title="Remove from comparison"
                              className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border transition-colors hover:bg-surface-muted"
                              style={{
                                borderColor: 'var(--token-semantic-colors-border-subtle)',
                                backgroundColor: 'var(--token-semantic-colors-surface-raised)',
                                color: 'var(--token-semantic-colors-text-tertiary)',
                              }}
                            >
                              <AppIcon name="x" size={14} />
                            </button>
                          </div>

                          <p
                            className="line-clamp-2 text-base font-bold leading-snug"
                            style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                          >
                            {biz.businessName}
                          </p>
                        </div>
                      </th>
                    ))}

                    {remainingSlots > 0 && suggestions.length > 0 ? (
                      <th
                        scope="col"
                        className="w-48 border-l px-4 py-4 align-middle text-center"
                        style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setPickerSearch('');
                            setPickerOpen(true);
                          }}
                          className="inline-flex w-full cursor-pointer flex-col items-center justify-center gap-1.5 border border-dashed px-3 py-4 text-xs font-semibold transition-colors hover:bg-surface-muted"
                          style={{
                            borderRadius: 'var(--token-semantic-radii-control)',
                            borderColor: 'var(--token-semantic-colors-border-default)',
                            backgroundColor: 'var(--token-semantic-colors-surface-raised)',
                            color: 'var(--token-semantic-colors-text-secondary)',
                          }}
                        >
                          <AppIcon
                            name="plus"
                            size={16}
                            color="var(--token-semantic-colors-interaction-primary-default)"
                          />
                          <span>Add Venue</span>
                        </button>
                      </th>
                    ) : null}
                  </tr>
                </thead>

                <tbody className="text-sm">
                  {/* Category */}
                  <tr
                    className="border-t"
                    style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                  >
                    <th
                      scope="row"
                      className="px-5 py-3.5 text-xs font-semibold"
                      style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                    >
                      Category
                    </th>
                    {enrichedVenues.map(({ biz }) => (
                      <td
                        key={`${biz.id}-cat`}
                        className="border-l px-4 py-3.5"
                        style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                      >
                        <Badge variant="info" size="sm">
                          {formatCategoryLabel(biz.category)}
                        </Badge>
                      </td>
                    ))}
                    {remainingSlots > 0 && suggestions.length > 0 ? (
                      <td
                        className="border-l"
                        style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                      />
                    ) : null}
                  </tr>

                  {/* Location */}
                  <tr
                    className="border-t"
                    style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                  >
                    <th
                      scope="row"
                      className="px-5 py-3.5 text-xs font-semibold"
                      style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                    >
                      Location
                    </th>
                    {enrichedVenues.map(({ biz }) => (
                      <td
                        key={`${biz.id}-city`}
                        className="border-l px-4 py-3.5 font-medium"
                        style={{
                          borderColor: 'var(--token-semantic-colors-border-subtle)',
                          color: 'var(--token-semantic-colors-text-primary)',
                        }}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <AppIcon
                            name="map-pin"
                            size={13}
                            color="var(--token-semantic-colors-text-tertiary)"
                          />
                          <span>{biz.city || 'Not specified'}</span>
                        </span>
                      </td>
                    ))}
                    {remainingSlots > 0 && suggestions.length > 0 ? (
                      <td
                        className="border-l"
                        style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                      />
                    ) : null}
                  </tr>

                  {/* Rating */}
                  <tr
                    className="border-t"
                    style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                  >
                    <th
                      scope="row"
                      className="px-5 py-3.5 text-xs font-semibold"
                      style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                    >
                      Rating
                    </th>
                    {enrichedVenues.map(({ biz, ratingNum, isTopRated }) => (
                      <td
                        key={`${biz.id}-rating`}
                        className="border-l px-4 py-3.5 font-bold tabular-nums"
                        style={{
                          ...NUMERIC_STYLE,
                          borderColor: 'var(--token-semantic-colors-border-subtle)',
                          color: isTopRated
                            ? 'var(--token-semantic-colors-feedback-success-text)'
                            : 'var(--token-semantic-colors-text-primary)',
                        }}
                      >
                        {ratingNum > 0 ? `★ ${ratingNum.toFixed(1)}` : 'New listing'}
                      </td>
                    ))}
                    {remainingSlots > 0 && suggestions.length > 0 ? (
                      <td
                        className="border-l"
                        style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                      />
                    ) : null}
                  </tr>

                  {/* Verification */}
                  <tr
                    className="border-t"
                    style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                  >
                    <th
                      scope="row"
                      className="px-5 py-3.5 text-xs font-semibold"
                      style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                    >
                      Verification
                    </th>
                    {enrichedVenues.map(({ biz }) => {
                      const verified = biz.verificationStatus === 'VERIFIED';
                      return (
                        <td
                          key={`${biz.id}-verify`}
                          className="border-l px-4 py-3.5"
                          style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                        >
                          <Badge variant={verified ? 'success' : 'neutral'} size="sm">
                            {verified ? 'Verified Host' : biz.verificationStatus || 'Pending'}
                          </Badge>
                        </td>
                      );
                    })}
                    {remainingSlots > 0 && suggestions.length > 0 ? (
                      <td
                        className="border-l"
                        style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                      />
                    ) : null}
                  </tr>

                  {/* Starting Price */}
                  <tr
                    className="border-t"
                    style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                  >
                    <th
                      scope="row"
                      className="px-5 py-3.5 text-xs font-semibold"
                      style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                    >
                      Starting Price
                    </th>
                    {enrichedVenues.map(({ biz, minMinor, currency, isBestPrice }) => (
                      <td
                        key={`${biz.id}-price`}
                        className="border-l px-4 py-3.5 text-base font-extrabold tabular-nums"
                        style={{
                          ...NUMERIC_STYLE,
                          borderColor: 'var(--token-semantic-colors-border-subtle)',
                          color: isBestPrice
                            ? 'var(--token-semantic-colors-interaction-primary-default)'
                            : 'var(--token-semantic-colors-text-primary)',
                        }}
                      >
                        {minMinor > 0 ? formatCurrency(minMinor / 100, currency) : 'On request'}
                      </td>
                    ))}
                    {remainingSlots > 0 && suggestions.length > 0 ? (
                      <td
                        className="border-l"
                        style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                      />
                    ) : null}
                  </tr>

                  {/* Services */}
                  <tr
                    className="border-t"
                    style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                  >
                    <th
                      scope="row"
                      className="px-5 py-3.5 align-top text-xs font-semibold"
                      style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                    >
                      Services
                    </th>
                    {enrichedVenues.map(({ biz, servicesCount, sampleServices }) => (
                      <td
                        key={`${biz.id}-services`}
                        className="border-l px-4 py-3.5 align-top"
                        style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                      >
                        <p
                          className="text-xs font-semibold"
                          style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                        >
                          {servicesCount > 0
                            ? `${servicesCount} ${servicesCount === 1 ? 'option' : 'options'}`
                            : 'Custom packages'}
                        </p>
                        {sampleServices.length > 0 ? (
                          <p
                            className="mt-0.5 line-clamp-2 text-xs"
                            style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                          >
                            {sampleServices.join(', ')}
                          </p>
                        ) : null}
                      </td>
                    ))}
                    {remainingSlots > 0 && suggestions.length > 0 ? (
                      <td
                        className="border-l"
                        style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                      />
                    ) : null}
                  </tr>

                  {/* CTA Footer Row */}
                  <tr
                    className="border-t"
                    style={{
                      borderColor: 'var(--token-semantic-colors-border-subtle)',
                      backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                    }}
                  >
                    <th scope="row" className="px-5 py-3.5">
                      <span className="sr-only">Inspect venue</span>
                    </th>
                    {enrichedVenues.map(({ biz }) => (
                      <td
                        key={`${biz.id}-cta`}
                        className="border-l px-4 py-3.5"
                        style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                      >
                        <Button
                          variant="primary"
                          size="sm"
                          fullWidth
                          onClick={() => router.push(`/discover/business/${biz.id}`)}
                          rightIcon={<AppIcon name="arrow-right" size={14} />}
                        >
                          Inspect Venue
                        </Button>
                      </td>
                    ))}
                    {remainingSlots > 0 && suggestions.length > 0 ? (
                      <td
                        className="border-l"
                        style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                      />
                    ) : null}
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {/* MOBILE / TABLET: Responsive Comparison Cards */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:hidden">
            {enrichedVenues.map(
              ({
                biz,
                minMinor,
                currency,
                ratingNum,
                servicesCount,
                isBestPrice,
                isTopRated,
              }) => {
                const verified = biz.verificationStatus === 'VERIFIED';
                return (
                  <Card
                    key={biz.id}
                    variant="outlined"
                    padding="md"
                    className="flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant="info" size="sm">
                              {formatCategoryLabel(biz.category)}
                            </Badge>
                            {isTopRated ? (
                              <Badge variant="success" size="sm">
                                Top Rated
                              </Badge>
                            ) : null}
                            {isBestPrice ? (
                              <Badge variant="info" size="sm">
                                Best Price
                              </Badge>
                            ) : null}
                          </div>
                          <Typography variant="h3" weight="bold" color="textPrimary">
                            {biz.businessName}
                          </Typography>
                        </div>

                        <button
                          type="button"
                          onClick={() => removeBusiness(biz.id)}
                          aria-label={`Remove ${biz.businessName} from comparison`}
                          className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border transition-colors hover:bg-surface-muted"
                          style={{
                            borderColor: 'var(--token-semantic-colors-border-subtle)',
                            backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                            color: 'var(--token-semantic-colors-text-tertiary)',
                          }}
                        >
                          <AppIcon name="x" size={15} />
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div
                          className="border px-3 py-2"
                          style={{
                            borderRadius: 'var(--token-semantic-radii-control)',
                            borderColor: 'var(--token-semantic-colors-border-subtle)',
                            backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                          }}
                        >
                          <span
                            className="block"
                            style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                          >
                            Starting Price
                          </span>
                          <span
                            className="mt-0.5 block text-sm font-extrabold tabular-nums"
                            style={{
                              ...NUMERIC_STYLE,
                              color: isBestPrice
                                ? 'var(--token-semantic-colors-interaction-primary-default)'
                                : 'var(--token-semantic-colors-text-primary)',
                            }}
                          >
                            {minMinor > 0
                              ? formatCurrency(minMinor / 100, currency)
                              : 'On request'}
                          </span>
                        </div>

                        <div
                          className="border px-3 py-2"
                          style={{
                            borderRadius: 'var(--token-semantic-radii-control)',
                            borderColor: 'var(--token-semantic-colors-border-subtle)',
                            backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                          }}
                        >
                          <span
                            className="block"
                            style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                          >
                            Rating
                          </span>
                          <span
                            className="mt-0.5 block text-sm font-extrabold tabular-nums"
                            style={{
                              ...NUMERIC_STYLE,
                              color: isTopRated
                                ? 'var(--token-semantic-colors-feedback-success-text)'
                                : 'var(--token-semantic-colors-text-primary)',
                            }}
                          >
                            {ratingNum > 0 ? `★ ${ratingNum.toFixed(1)}` : 'New listing'}
                          </span>
                        </div>
                      </div>

                      <div>
                        {[
                          { label: 'City', value: biz.city || 'Not specified' },
                          {
                            label: 'Verification',
                            value: verified ? 'Verified Host' : biz.verificationStatus || 'Pending',
                          },
                          {
                            label: 'Services',
                            value:
                              servicesCount > 0
                                ? `${servicesCount} ${servicesCount === 1 ? 'option' : 'options'}`
                                : 'Custom packages',
                          },
                        ].map((row, rIdx) => (
                          <div
                            key={row.label}
                            className="flex items-center justify-between gap-2 py-2 text-xs"
                            style={
                              rIdx > 0
                                ? {
                                    borderTop:
                                      '1px solid var(--token-semantic-colors-border-subtle)',
                                  }
                                : undefined
                            }
                          >
                            <span style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                              {row.label}
                            </span>
                            <span
                              className="font-semibold"
                              style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                            >
                              {row.value}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <Button
                      variant="primary"
                      size="sm"
                      fullWidth
                      onClick={() => router.push(`/discover/business/${biz.id}`)}
                      rightIcon={<AppIcon name="arrow-right" size={14} />}
                    >
                      Inspect Venue
                    </Button>
                  </Card>
                );
              },
            )}
          </div>
        </>
      )}

      {/* Add Venue Modal */}
      <Modal
        isOpen={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title="Add Venue to Comparison"
        description={`Select up to ${remainingSlots} more ${
          remainingSlots === 1 ? 'venue' : 'venues'
        } in ${defaultSuggestTarget.city ? `${defaultSuggestTarget.city} · ${regionMeta.label}` : regionMeta.label}.`}
        size="md"
        footer={
          <div className="flex w-full items-center justify-between gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setPickerOpen(false);
                router.push('/discover');
              }}
              leftIcon={<AppIcon name="compass" size={14} />}
            >
              Browse All in Explore
            </Button>
            <Button variant="primary" size="sm" onClick={() => setPickerOpen(false)}>
              Done
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          <Input
            placeholder="Filter suggested venues by name, city, or category..."
            value={pickerSearch}
            onChangeText={setPickerSearch}
            leftIcon={<AppIcon name="search" size={14} />}
          />

          {suggestionsLoading ? (
            <div className="space-y-2">
              <Skeleton height={54} />
              <Skeleton height={54} />
              <Skeleton height={54} />
            </div>
          ) : suggestionsError ? (
            <EmptyState compact contained={false} icon="compass"
              title="Unable to Load Suggestions"
              description="Current venue suggestions could not be verified. Please try again."
              actionLabel="Try Again" onAction={() => { void retrySuggestions(); }}
            />
          ) : availableSuggestions.length === 0 ? (
            <EmptyState
              compact
              contained={false}
              icon="compass"
              title="No More Suggestions Here"
              description="Open Explore to discover and compare venues across any destination."
            />
          ) : (
            <div className="max-h-72 space-y-2 overflow-y-auto pr-1 app-scroll-region">
              {availableSuggestions.map((b) => (
                <div
                  key={b.id}
                  className="flex items-center justify-between gap-3 border p-3"
                  style={{
                    borderRadius: 'var(--token-semantic-radii-control)',
                    borderColor: 'var(--token-semantic-colors-border-subtle)',
                    backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                  }}
                >
                  <div className="min-w-0">
                    <Typography variant="bodySm" weight="bold" color="textPrimary" truncate>
                      {b.businessName}
                    </Typography>
                    <Typography variant="caption" color="textSecondary" truncate>
                      {b.city}
                    </Typography>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={remainingSlots === 0}
                    onClick={() => {
                      addBusiness(b.id);
                      if (remainingSlots <= 1) setPickerOpen(false);
                    }}
                    leftIcon={<AppIcon name="plus" size={13} />}
                  >
                    Add
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}

export default function ComparePage() {
  return (
    <Suspense fallback={<RouteLoadingView />}>
      <CompareInner />
    </Suspense>
  );
}// 'use client';

// import React, { Suspense, useMemo, useState } from 'react';
// import { useRouter, useSearchParams } from 'next/navigation';
// import {
//   useCompareBusinesses,
//   useDestinationBusinesses,
//   useMasterDestinations,
// } from '@/hooks/useLocal';
// import { formatCurrency } from '@/lib/formatters';
// import { getRegionMeta, useRegionStore } from '@/stores/region.store';
// import { RouteLoadingView } from '@/components/common/RouteBoundaries';
// import { AppIcon } from '@/design-system/components/AppIcon';
// import { Badge } from '@/design-system/components/Badge';
// import { Button } from '@/design-system/components/Button';
// import { Card } from '@/design-system/components/Card';
// import { EmptyState, Skeleton } from '@/design-system/components/Feedback';
// import { Typography } from '@/design-system/components/Typography';

// interface DestEntry {
//   city?: string;
//   name?: string;
//   country?: string;
//   regionCode?: string;
// }

// function CompareInner() {
//   const router = useRouter();
//   const searchParams = useSearchParams();
//   const initialIds = searchParams.get('ids') || '';
//   const [idsInput, setIdsInput] = useState(initialIds);

//   const regionCode = useRegionStore((s) => s.regionCode);
//   const regionMeta = getRegionMeta(regionCode);
//   const { data: destinationsRaw } = useMasterDestinations();

//   const defaultSuggestTarget = useMemo(() => {
//     const raw = destinationsRaw as { destinations?: DestEntry[] } | DestEntry[] | undefined;
//     const list = Array.isArray(raw) ? raw : raw?.destinations || [];
//     const firstRegional = list.find(
//       (d) => !d.regionCode || d.regionCode.toUpperCase() === regionCode,
//     );
//     return {
//       city: firstRegional?.city || firstRegional?.name || undefined,
//       country: firstRegional?.country || regionMeta.label,
//     };
//   }, [destinationsRaw, regionCode, regionMeta.label]);

//   const { data: comparedBusinesses = [], isLoading } = useCompareBusinesses(idsInput);
//   const { data: suggestions = [] } = useDestinationBusinesses(
//     defaultSuggestTarget.city,
//     defaultSuggestTarget.country,
//   );

//   const idList = useMemo(
//     () => idsInput.split(',').map((s) => s.trim()).filter(Boolean),
//     [idsInput],
//   );

//   const removeBusiness = (removeId: string) => {
//     const next = idList.filter((id) => id !== removeId).join(',');
//     setIdsInput(next);
//     router.replace(next ? `/compare?ids=${encodeURIComponent(next)}` : '/compare');
//   };

//   const addBusiness = (id: string) => {
//     if (idList.includes(id)) return;
//     const next = [...idList, id].slice(0, 4).join(',');
//     setIdsInput(next);
//     router.replace(`/compare?ids=${encodeURIComponent(next)}`);
//   };

//   return (
//     <div className="mx-auto max-w-6xl space-y-6">
//       <div className="flex flex-wrap items-center justify-between gap-3">
//         <div className="flex items-center gap-3">
//           <Button
//             variant="ghost"
//             size="sm"
//             onClick={() => router.back()}
//             leftIcon={<AppIcon name="arrow-left" size={18} />}
//           >
//             Back
//           </Button>
//           <div>
//             <Typography variant="h1" weight="bold" color="textPrimary">
//               Compare Venues
//             </Typography>
//             <Typography variant="caption" color="textSecondary">
//               Side-by-side comparison across ratings, pricing, verification, and services.
//             </Typography>
//           </div>
//         </div>

//         <Button variant="outline" size="sm" onClick={() => router.push('/discover')}>
//           Browse Explore
//         </Button>
//       </div>

//       {isLoading ? (
//         <Skeleton height={240} />
//       ) : comparedBusinesses.length === 0 ? (
//         <div className="space-y-6">
//           <Card variant="outlined" padding="lg">
//             <EmptyState
//               icon="columns"
//               title="No Venues Selected"
//               description="Select venues from Explore or add suggestions below to compare side-by-side."
//               actionLabel="Go to Explore"
//               onAction={() => router.push('/discover')}
//             />
//           </Card>

//           {suggestions.length > 0 && (
//             <Card variant="outlined" padding="md" className="space-y-3">
//               <Typography variant="h3" weight="bold" color="textPrimary">
//                 Quick Add Venues ({defaultSuggestTarget.city || regionMeta.label})
//               </Typography>
//               <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
//                 {suggestions.slice(0, 6).map((b) => (
//                   <Card key={b.id} variant="outlined" padding="sm">
//                     <div className="flex items-center justify-between gap-2">
//                       <div>
//                         <Typography variant="body" weight="semibold" color="textPrimary">
//                           {b.businessName}
//                         </Typography>
//                         <Typography variant="caption" color="textSecondary">
//                           {b.city}
//                         </Typography>
//                       </div>
//                       <Button size="sm" variant="outline" onClick={() => addBusiness(b.id)}>
//                         + Compare
//                       </Button>
//                     </div>
//                   </Card>
//                 ))}
//               </div>
//             </Card>
//           )}
//         </div>
//       ) : (
//         <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
//           {comparedBusinesses.map((biz) => {
//             const prices = (biz.services || [])
//               .map((s) => s.basePriceMinor ?? s.priceMinor ?? 0)
//               .filter((p) => p > 0);
//             const minMinor = prices.length > 0 ? Math.min(...prices) : 0;
//             const bizCurrency =
//               biz.currency ||
//               biz.services?.[0]?.currency ||
//               regionMeta.currency;

//             return (
//               <Card key={biz.id} variant="outlined" padding="md" className="space-y-4">
//                 <div className="flex items-start justify-between gap-2">
//                   <Typography variant="h3" weight="bold" color="textPrimary">
//                     {biz.businessName}
//                   </Typography>
//                   <button
//                     type="button"
//                     onClick={() => removeBusiness(biz.id)}
//                     aria-label="Remove from comparison"
//                     style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
//                   >
//                     <AppIcon name="x" size={16} />
//                   </button>
//                 </div>

//                 <div className="divide-y text-sm" style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}>
//                   <div className="flex justify-between py-2">
//                     <span className="text-text-secondary">Category</span>
//                     <Badge variant="default" size="sm">
//                       {String(biz.category).toUpperCase()}
//                     </Badge>
//                   </div>
//                   <div className="flex justify-between py-2">
//                     <span className="text-text-secondary">City</span>
//                     <span className="font-medium text-text-primary">{biz.city}</span>
//                   </div>
//                   <div className="flex justify-between py-2">
//                     <span className="text-text-secondary">Rating</span>
//                     <span className="font-bold text-text-primary tabular-nums">
//                       {typeof biz.rating === 'number' && biz.rating > 0
//                         ? `★ ${biz.rating.toFixed(1)}`
//                         : 'New'}
//                     </span>
//                   </div>
//                   <div className="flex justify-between py-2">
//                     <span className="text-text-secondary">Verified</span>
//                     <Badge variant={biz.verificationStatus === 'VERIFIED' ? 'success' : 'default'} size="sm">
//                       {biz.verificationStatus || 'PENDING'}
//                     </Badge>
//                   </div>
//                   <div className="flex justify-between py-2 tabular-nums">
//                     <span className="text-text-secondary">Starting Price</span>
//                     <span className="font-bold text-text-primary">
//                       {minMinor > 0 ? formatCurrency(minMinor / 100, bizCurrency) : 'Quote'}
//                     </span>
//                   </div>
//                 </div>

//                 <Button
//                   variant="primary"
//                   size="sm"
//                   className="w-full"
//                   onClick={() => router.push(`/discover/business/${biz.id}`)}
//                 >
//                   Inspect Venue
//                 </Button>
//               </Card>
//             );
//           })}
//         </div>
//       )}
//     </div>
//   );
// }

// export default function ComparePage() {
//   return (
//     <Suspense fallback={<RouteLoadingView />}>
//       <CompareInner />
//     </Suspense>
//   );
// }
