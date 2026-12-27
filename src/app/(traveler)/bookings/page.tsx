'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  useCancelBookingRequest,
  useTravelerBookings,
  useTravelerConversations,
} from '@/hooks/useLocal';
import { formatCurrency, formatDateRange, formatDateTime } from '@/lib/formatters';
import { HeroHorizonBackdrop } from '@/components/dashboard/DashboardArtwork';
import { BackgroundPattern } from '@/components/background-patterns';
import { showConfirmDialog } from '@/stores/dialog.store';
import { showToast } from '@/stores/toast.store';
import type { BookingRequest } from '@/types/local.types';
import { AppIcon, type AppIconName } from '@/design-system/components/AppIcon';
import { Badge, type BadgeVariant } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { EmptyState, RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
import { Input } from '@/design-system/components/Input';
import { Modal } from '@/design-system/components/Modal';
import { ScrollableTabs } from '@/design-system/components/SegmentedControl';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/components/Table';
import { Typography } from '@/design-system/components/Typography';

type FilterTab = 'ALL' | 'REQUESTED' | 'ACCEPTED' | 'COMPLETED' | 'CANCELLED';
type BookingsViewMode = 'cards' | 'table';

const FILTER_TABS: Array<{ key: FilterTab; label: string }> = [
  { key: 'ALL', label: 'All' },
  { key: 'REQUESTED', label: 'Requested' },
  { key: 'ACCEPTED', label: 'Accepted' },
  { key: 'COMPLETED', label: 'Completed' },
  { key: 'CANCELLED', label: 'Cancelled' },
];

const CANCELLED_STATUSES = new Set(['CANCELLED', 'DECLINED', 'REJECTED', 'EXPIRED']);

const NUMERIC_STYLE: React.CSSProperties = {
  fontFamily: 'var(--token-semantic-typography-numeric-family)',
  fontVariantNumeric: 'var(--token-semantic-typography-currency-variant)',
};

function getStatus(booking: BookingRequest): string {
  return String(booking.status || 'REQUESTED').toUpperCase();
}

function matchesFilter(status: string, filter: FilterTab): boolean {
  if (filter === 'ALL') return true;
  if (filter === 'REQUESTED') return status === 'REQUESTED' || status === 'PENDING';
  if (filter === 'ACCEPTED') return status === 'ACCEPTED' || status === 'CONFIRMED';
  if (filter === 'CANCELLED') return CANCELLED_STATUSES.has(status);
  return status === filter;
}

type NormalizedCategory = 'STAY' | 'DINING' | 'TRANSPORT' | 'RENTAL' | 'ACTIVITY' | 'OTHER';

const CATEGORY_ATTRIBUTE_WHITELIST: Record<Exclude<NormalizedCategory, 'OTHER'>, Set<string>> = {
  STAY: new Set([
    'roomtype',
    'bedtype',
    'maxguests',
    'hasac',
    'floorarea',
    'viewtype',
    'checkinout',
    'checkintime',
    'checkouttime',
    'maxcapacity',
    'roomcount',
  ]),
  DINING: new Set([
    'cuisine',
    'isveg',
    'isvegan',
    'mealperiod',
    'dietaryoptions',
    'seatingtype',
    'maxguests',
    'maxcapacity',
  ]),
  TRANSPORT: new Set([
    'vehicletype',
    'transmission',
    'fueltype',
    'seatingcapacity',
    'driverincluded',
    'luggagecapacity',
    'maxcapacity',
  ]),
  RENTAL: new Set([
    'vehicletype',
    'transmission',
    'fueltype',
    'seatingcapacity',
    'depositrequired',
    'mileage',
    'maxcapacity',
  ]),
  ACTIVITY: new Set([
    'duration',
    'grouptype',
    'difficulty',
    'language',
    'maxguests',
    'maxcapacity',
    'meetingpoint',
  ]),
};

function resolveNormalizedCategory(booking: BookingRequest): NormalizedCategory {
  const raw = (
    booking.businessCategory ||
    booking.business?.category ||
    booking.bookingType ||
    booking.service?.serviceType ||
    ''
  )
    .trim()
    .toLowerCase();
  if (!raw) return 'OTHER';
  if (
    raw.includes('stay') ||
    raw.includes('hotel') ||
    raw.includes('room') ||
    raw.includes('villa') ||
    raw.includes('resort') ||
    raw.includes('hostel')
  ) {
    return 'STAY';
  }
  if (
    raw.includes('din') ||
    raw.includes('rest') ||
    raw.includes('food') ||
    raw.includes('cafe') ||
    raw.includes('table')
  ) {
    return 'DINING';
  }
  if (raw.includes('cab') || raw.includes('taxi') || raw.includes('trans')) {
    return 'TRANSPORT';
  }
  if (raw.includes('rent') || raw.includes('bike') || raw.includes('car')) {
    return 'RENTAL';
  }
  if (raw.includes('tour') || raw.includes('act') || raw.includes('pack') || raw.includes('exp')) {
    return 'ACTIVITY';
  }
  return 'OTHER';
}

function getBookingCoverUrl(booking: BookingRequest): string | null {
  const attrs = booking.service?.attributes;
  if (!attrs) return null;
  const candidate = attrs.imageUrl ?? attrs.imageurl;
  return typeof candidate === 'string' && candidate.trim().length > 0 ? candidate.trim() : null;
}

function getServiceDetailsSubtitle(booking: BookingRequest, category: NormalizedCategory): string {
  const rawType = booking.service?.serviceType?.trim().toLowerCase();
  const rawUnit = booking.service?.priceUnit?.trim().toLowerCase();

  // Prevent leaked dining descriptors ("Table · Per Person") on stay accommodations
  if (category === 'STAY') {
    const cleanType = !rawType || rawType === 'table' ? 'Room' : formatLabel(rawType);
    const cleanUnit =
      !rawUnit || rawUnit === 'per_person' ? 'Per Night' : formatLabel(rawUnit);
    return `${cleanType} · ${cleanUnit}`;
  }

  return [
    rawType ? formatLabel(rawType) : 'Reserved service',
    rawUnit ? formatLabel(rawUnit) : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

function getFilteredServiceAttributes(
  booking: BookingRequest,
  category: NormalizedCategory,
): Array<[string, unknown]> {
  const excluded = new Set(['amenities', 'inclusions', 'imageurl', 'videourl']);
  const allowlist = category === 'OTHER' ? new Set(Object.values(CATEGORY_ATTRIBUTE_WHITELIST).flatMap(keys=>[...keys]).filter(key=>key!=='meetingpoint')) : CATEGORY_ATTRIBUTE_WHITELIST[category];

  return Object.entries(booking.service?.attributes || {}).filter(([key, value]) => {
    const lower = key.toLowerCase();
    if (excluded.has(lower)) return false;
    if (!allowlist.has(lower)) return false;
    return formatAttributeValue(value) !== null;
  });
}

function BookingCardMedia({
  imageUrl,
  alt,
  category,
}: {
  imageUrl: string | null;
  alt: string;
  category?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (imageUrl && !failed) {
    return (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img
        src={imageUrl}
        alt={alt}
        loading="lazy"
        onError={() => setFailed(true)}
        className="h-11 w-11 shrink-0 border object-cover"
        style={{
          borderRadius: 'var(--token-semantic-radii-control)',
          borderColor: 'var(--token-semantic-colors-border-subtle)',
        }}
      />
    );
  }

  return (
    <span
      className="inline-flex h-11 w-11 shrink-0 items-center justify-center border"
      style={{
        borderRadius: 'var(--token-semantic-radii-control)',
        borderColor: 'var(--token-semantic-colors-border-subtle)',
        color: 'var(--token-semantic-colors-interaction-primary-default)',
        backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
      }}
    >
      <AppIcon name={getCategoryIcon(category)} size={19} />
    </span>
  );
}

function getStatusVariant(status: string): BadgeVariant {
  if (['ACCEPTED', 'CONFIRMED', 'COMPLETED'].includes(status)) return 'success';
  if (CANCELLED_STATUSES.has(status)) return 'danger';
  if (['REQUESTED', 'PENDING'].includes(status)) return 'warning';
  return 'neutral';
}

function formatLabel(value?: string | null): string {
  if (!value) return 'Booking';
  return value
    .replace(/[_-]+/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function getCategoryIcon(category?: string): AppIconName {
  const normalized = (category || '').toLowerCase();
  if (normalized.includes('stay') || normalized.includes('hotel')) return 'hotel';
  if (
    normalized.includes('dining') ||
    normalized.includes('food') ||
    normalized.includes('restaurant')
  ) {
    return 'utensils';
  }
  if (normalized.includes('transport') || normalized.includes('ride')) return 'car';
  if (normalized.includes('tour') || normalized.includes('activity')) return 'compass';
  return 'ticket';
}

function getBookingPeriod(booking: BookingRequest): string {
  const start =
    booking.checkInDate ||
    booking.requestedDates?.checkIn ||
    booking.requestedDates?.date ||
    booking.startAt ||
    booking.bookingDate;
  const end =
    booking.checkOutDate ||
    booking.requestedDates?.checkOut ||
    booking.endAt;
  return start ? formatDateRange(start, end) : 'Dates to be confirmed';
}

function formatPaymentMode(mode?: string): string {
  if (mode === 'PAY_AT_HOST') return 'Pay at venue';
  if (mode === 'ONLINE_ESCROW') return 'Online payment (capture not verified)';
  return 'Payment method not selected';
}

function formatAttributeLabel(key: string): string {
  const labels: Record<string, string> = {
    hasAc: 'Air conditioning',
    isVeg: 'Vegetarian',
    bedType: 'Bed type',
    maxGuests: 'Maximum guests',
    roomType: 'Room type',
    viewType: 'View',
    floorArea: 'Floor area',
    mealPeriod: 'Meal period',
  };
  return labels[key] || formatLabel(key);
}

function formatAttributeValue(value: unknown): string | null {
  if (typeof value === 'string') return value.trim() || null;
  if (typeof value === 'number' && Number.isFinite(value)) return value.toLocaleString();
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value) && value.every((item) => typeof item === 'string')) {
    return value.join(', ');
  }
  return null;
}

function getStringValues(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

function BookingMeta({
  icon,
  label,
  value,
}: {
  icon: AppIconName;
  label: string;
  value: string;
}) {
  return (
    <div className="flex min-w-0 items-start gap-2.5">
      <AppIcon
        name={icon}
        size={15}
        className="mt-0.5 shrink-0"
        color="var(--token-semantic-colors-text-secondary)"
      />
      <div className="min-w-0">
        <Typography variant="caption" color="textSecondary" className="block">
          {label}
        </Typography>
        <Typography variant="bodySm" weight="semibold" color="textPrimary" className="break-words">
          {value}
        </Typography>
      </div>
    </div>
  );
}

export default function BookingsPage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<FilterTab>('ALL');
  const [viewMode, setViewMode] = useState<BookingsViewMode>('cards');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedBooking, setSelectedBooking] = useState<BookingRequest | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const { data: bookings = [], isLoading, isError, refetch } = useTravelerBookings();
  const { data: conversations = [] } = useTravelerConversations();
  const cancelMutation = useCancelBookingRequest();

  const filteredBookings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return bookings.filter((booking) => {
      if (!booking || !matchesFilter(getStatus(booking), activeTab)) {
        return false;
      }
      if (!q) return true;
      const venue = (
        booking.businessName ||
        booking.business?.businessName ||
        ''
      ).toLowerCase();
      const service = (
        booking.service?.serviceName ||
        booking.serviceName ||
        ''
      ).toLowerCase();
      const city = (booking.business?.city || '').toLowerCase();
      const ref = (booking.bookingReference || booking.id || '').toLowerCase();
      return (
        venue.includes(q) ||
        service.includes(q) ||
        city.includes(q) ||
        ref.includes(q)
      );
    });
  }, [bookings, activeTab, searchQuery]);

  const filterTabs = useMemo(
    () =>
      FILTER_TABS.map((tab) => ({
        ...tab,
        count:
          tab.key === 'ALL'
            ? bookings.length
            : bookings.filter((booking) => matchesFilter(getStatus(booking), tab.key)).length,
      })),
    [bookings],
  );

  const awaitingCount = bookings.filter((booking) =>
    ['REQUESTED', 'PENDING'].includes(getStatus(booking)),
  ).length;
  const confirmedCount = bookings.filter((booking) =>
    ['ACCEPTED', 'CONFIRMED'].includes(getStatus(booking)),
  ).length;

  const hasActiveFilter = activeTab !== 'ALL' || searchQuery.trim().length > 0;

  const handleCancel = (requestId: string) => {
    showConfirmDialog({
      title: 'Cancel Booking Request?',
      message: 'This withdraws your reservation request from the host.',
      confirmLabel: 'Cancel Booking',
      destructive: true,
      onConfirm: () => {
        setCancellingId(requestId);
        cancelMutation.mutate(requestId, {
          onSuccess: () => {
            setCancellingId(null);
            showToast.info('Cancelled', 'Booking request cancelled.');
            setSelectedBooking((current) => (current?.id === requestId ? null : current));
          },
          onError: (error) => {
            setCancellingId(null);
            showToast.error(
              'Could not cancel booking',
              error instanceof Error ? error.message : 'Please try again.',
            );
          },
        });
      },
    });
  };

  const openFullBooking = (booking: BookingRequest) => {
    setSelectedBooking(null);
    router.push(`/bookings/${booking.id}`);
  };

  return (
    <div
      data-testid="bookings-page-shell"
      className="w-full min-w-0 space-y-3 sm:space-y-4 md:flex md:h-[calc(100dvh-8.25rem)] md:flex-col md:overflow-hidden"
    >
      {/* Hero Header */}
      <section
        className="relative isolate shrink-0 overflow-hidden border px-4 py-3 sm:px-5 sm:py-3.5"
        style={{
          borderRadius: 'var(--token-semantic-radii-card)',
          backgroundColor: 'var(--token-semantic-colors-surface-raised)',
          borderColor: 'var(--token-semantic-colors-border-subtle)',
          boxShadow: 'var(--token-semantic-shadows-card)',
        }}
      >
        <HeroHorizonBackdrop fadeTo="raised" />
        <BackgroundPattern
          variant="hero"
          density="subtle"
          className="absolute inset-0 z-0"
        />
        <header className="relative z-10 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <Typography
              variant="overline"
              weight="bold"
              style={{ color: 'var(--token-semantic-colors-interaction-primary-default)' }}
            >
              YOUR TRAVEL
            </Typography>
            <Typography variant="h2" weight="bold" color="textPrimary" className="mt-0.5">
              Bookings &amp; Reservations
            </Typography>
            <Typography variant="bodySm" color="textSecondary" className="mt-0.5">
              Keep your plans, host updates, and reservation passes together.
            </Typography>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => router.push('/discover')}
            leftIcon={<AppIcon name="compass" size={15} />}
            className="self-start sm:self-auto"
          >
            Explore venues
          </Button>
        </header>
      </section>

      {/* KPI Strip */}
      <section
        aria-label="Booking overview"
        className="grid shrink-0 grid-cols-3 gap-2 sm:gap-3"
      >
        {[
          { label: 'Total', fullLabel: 'Total bookings', count: bookings.length, icon: 'calendar' as const },
          { label: 'Pending', fullLabel: 'Awaiting host', count: awaitingCount, icon: 'clock' as const },
          { label: 'Confirmed', fullLabel: 'Confirmed', count: confirmedCount, icon: 'check-circle' as const },
        ].map((item) => (
          <Card key={item.fullLabel} variant="outlined" padding="sm">
            <div className="flex items-center justify-between gap-2 sm:gap-3">
              <div className="min-w-0">
                <Typography variant="caption" color="textSecondary" className="block sm:hidden">
                  {item.label}
                </Typography>
                <Typography variant="caption" color="textSecondary" className="hidden sm:block truncate">
                  {item.fullLabel}
                </Typography>
                <Typography
                  variant="h3"
                  weight="bold"
                  color="textPrimary"
                  className="mt-0.5 tabular-nums"
                >
                  {item.count.toLocaleString()}
                </Typography>
              </div>
              <span
                className="hidden sm:inline-flex h-9 w-9 shrink-0 items-center justify-center border"
                style={{
                  borderRadius: 'var(--token-semantic-radii-control)',
                  borderColor: 'var(--token-semantic-colors-border-subtle)',
                  color: 'var(--token-semantic-colors-interaction-primary-default)',
                  backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
                }}
              >
                <AppIcon name={item.icon} size={17} />
              </span>
            </div>
          </Card>
        ))}
      </section>

      {/* Filter & View Switcher Toolbar */}
      <Card variant="outlined" padding="sm" className="shrink-0 space-y-2.5 sm:px-4 sm:py-3">
        <div className="flex flex-col justify-between gap-2.5 lg:flex-row lg:items-center">
          <div className="min-w-0">
            <Typography variant="h3" weight="bold" color="textPrimary">
              Your reservations
            </Typography>
            <Typography variant="caption" color="textSecondary">
              Select a booking to inspect service details, host info, and activity.
            </Typography>
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap shrink-0">
            {bookings.length > 0 ? (
              <div className="w-full sm:w-64">
                <Input
                  placeholder="Search venue, city, or ref..."
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  leftIcon={<AppIcon name="search" size={14} />}
                />
              </div>
            ) : null}
            <div
              role="group"
              aria-label="Bookings display view"
              className="inline-flex shrink-0 items-center gap-1 rounded-full border p-1"
              style={{
                borderColor: 'var(--token-semantic-colors-border-subtle)',
                backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
              }}
            >
              {(
                [
                  { key: 'cards', label: 'Cards', icon: 'layout-grid' },
                  { key: 'table', label: 'Table', icon: 'table-2' },
                ] as const
              ).map((option) => {
                const active = viewMode === option.key;
                return (
                  <button
                    key={option.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setViewMode(option.key)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold transition-colors"
                    style={{
                      backgroundColor: active
                        ? 'var(--token-semantic-colors-interaction-primary-default)'
                        : 'transparent',
                      color: active
                        ? 'var(--token-semantic-colors-interaction-on-primary)'
                        : 'var(--token-semantic-colors-text-secondary)',
                    }}
                  >
                    <AppIcon name={option.icon} size={13} />
                    <span>{option.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <ScrollableTabs<FilterTab>
          tabs={filterTabs}
          activeKey={activeTab}
          onChange={setActiveTab}
          size="sm"
          ariaLabel="Filter bookings by status"
        />
      </Card>

      {/* Fixed-screen inner scrollable bookings area */}
      <div
        data-testid="bookings-viewport"
        className="w-full min-w-0 md:flex md:min-h-0 md:flex-1 md:flex-col"
      >
        {isLoading && bookings.length === 0 ? (
          <div className="grid gap-4 xl:grid-cols-2 md:min-h-0 md:flex-1 app-scroll-region">
            <Skeleton height={212} />
            <Skeleton height={212} />
            <Skeleton height={212} />
            <Skeleton height={212} />
          </div>
        ) : isError && bookings.length === 0 ? (
          <RetryErrorState
            title="Unable to load bookings"
            message="Could not retrieve your booking requests."
            onRetry={() => void refetch()}
          />
        ) : filteredBookings.length === 0 ? (
          <Card variant="outlined" padding="lg">
            <EmptyState
              icon="calendar"
              title={
                bookings.length === 0
                  ? 'No bookings yet'
                  : 'No matching bookings'
              }
              description={
                bookings.length === 0
                  ? 'Your stays, dining reservations, and tours will appear here once requested.'
                  : 'No reservations match your current tab or search query.'
              }
              actionLabel={
                bookings.length === 0
                  ? 'Explore venues'
                  : hasActiveFilter
                    ? 'Clear filters'
                    : undefined
              }
              onAction={() => {
                if (bookings.length === 0) {
                  router.push('/discover');
                } else {
                  setActiveTab('ALL');
                  setSearchQuery('');
                }
              }}
            />
          </Card>
        ) : viewMode === 'table' ? (
          <div className="flex min-w-0 flex-col gap-3 md:min-h-0 md:flex-1">
            <Card
              variant="outlined"
              padding="none"
              className="flex w-full flex-col overflow-hidden md:min-h-0 md:flex-1"
            >
              <Table
                aria-label="Bookings table view"
                containerClassName="border-0 rounded-none md:min-h-0 md:flex-1 app-scroll-region"
              >
                <TableHeader className="sticky top-0 z-10">
                  <TableRow>
                    <TableHead className="px-3">Venue &amp; Service</TableHead>
                    <TableHead className="px-3">Dates</TableHead>
                    <TableHead className="hidden 2xl:table-cell px-3">Payment</TableHead>
                    <TableHead className="px-3">Ref</TableHead>
                    <TableHead className="px-3">Status</TableHead>
                    <TableHead className="px-3 text-right">Total</TableHead>
                    <TableHead className="px-3 text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredBookings.map((booking) => {
                    const status = getStatus(booking);
                    const isCancelled = CANCELLED_STATUSES.has(status);
                    const canCancel = status === 'REQUESTED' || status === 'PENDING';
                    const category =
                      booking.businessCategory ||
                      booking.business?.category ||
                      booking.bookingType;
                    const serviceName =
                      booking.service?.serviceName || booking.serviceName || formatLabel(category);
                    const guestCount =
                      booking.guestCount ?? booking.requestedDates?.partySize;
                    const currency =
                      booking.currency || booking.priceBreakdown?.currency || 'INR';
                    const amountMinor =
                      booking.priceBreakdown?.travelerPaysMinor ??
                      booking.priceSnapshotMinor ??
                      0;
                    const date = getBookingPeriod(booking);
                    const city = booking.business?.city;
                    const coverImageUrl = getBookingCoverUrl(booking);

                    return (
                      <TableRow
                        key={booking.id}
                        onClick={() => setSelectedBooking(booking)}
                        className={`cursor-pointer hover:bg-black/[0.025] ${isCancelled ? 'opacity-80' : ''}`}
                      >
                        <TableCell className="px-3 py-3 min-w-[180px] max-w-[260px]">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <BookingCardMedia
                              imageUrl={coverImageUrl}
                              alt={serviceName}
                              category={category}
                            />
                            <div className="min-w-0">
                              <Typography
                                variant="bodySm"
                                weight="bold"
                                color="textPrimary"
                                className="block truncate"
                              >
                                {booking.businessName || booking.business?.businessName || 'Venue booking'}
                              </Typography>
                              <Typography
                                variant="caption"
                                color="textSecondary"
                                className="block truncate"
                              >
                                {[
                                  serviceName,
                                  city,
                                  guestCount
                                    ? `${guestCount} ${guestCount === 1 ? 'guest' : 'guests'}`
                                    : null,
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </Typography>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="px-3 py-3 whitespace-nowrap text-xs text-text-secondary">
                          {date}
                        </TableCell>
                        <TableCell className="hidden 2xl:table-cell px-3 py-3 whitespace-nowrap text-xs text-text-secondary">
                          {formatPaymentMode(booking.paymentMode)}
                        </TableCell>
                        <TableCell className="px-3 py-3 whitespace-nowrap">
                          <span
                            className="rounded border px-2 py-0.5 font-mono text-xs font-medium"
                            style={{
                              borderColor: 'var(--token-semantic-colors-border-subtle)',
                              backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                              color: 'var(--token-semantic-colors-text-secondary)',
                            }}
                          >
                            {booking.bookingReference || booking.id.slice(-6)}
                          </span>
                        </TableCell>
                        <TableCell className="px-3 py-3 whitespace-nowrap">
                          <Badge variant={getStatusVariant(status)} size="sm">
                            {formatLabel(status)}
                          </Badge>
                        </TableCell>
                        <TableCell
                          className="px-3 py-3 whitespace-nowrap text-right font-bold tabular-nums"
                          style={NUMERIC_STYLE}
                        >
                          {formatCurrency(amountMinor / 100, currency)}
                        </TableCell>
                        <TableCell className="px-3 py-3 whitespace-nowrap text-right">
                          <div
                            className="inline-flex items-center justify-end gap-1.5"
                            onClick={(event) => event.stopPropagation()}
                          >
                            {canCancel ? (
                              <Button
                                variant="danger"
                                size="sm"
                                isLoading={cancellingId === booking.id && cancelMutation.isPending}
                                onClick={() => handleCancel(booking.id)}
                              >
                                Cancel
                              </Button>
                            ) : null}
                            <Button
                              variant={isCancelled ? 'outline' : 'primary'}
                              size="sm"
                              onClick={() => setSelectedBooking(booking)}
                              rightIcon={<AppIcon name="arrow-right" size={14} />}
                            >
                              {status === 'ACCEPTED' ? 'Checkout' : 'View'}
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </Card>
            {conversations.length > 0 ? (
              <Card variant="outlined" padding="sm" className="shrink-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Typography variant="caption" weight="bold" color="textSecondary">
                    HOST CONVERSATIONS ({conversations.length})
                  </Typography>
                  <div className="flex flex-wrap items-center gap-2">
                    {conversations.slice(0, 4).map((conv) => (
                      <Button
                        key={conv.id}
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          router.push(
                            conv.bookingRequestId
                              ? `/bookings/${conv.bookingRequestId}`
                              : `/discover/business/${conv.businessId}`,
                          )
                        }
                      >
                        {conv.business?.businessName || 'Host Inquiry'}
                        {conv.unreadByTraveler > 0 ? ` (${conv.unreadByTraveler})` : ''}
                      </Button>
                    ))}
                  </div>
                </div>
              </Card>
            ) : null}
          </div>
        ) : (
          <div
            data-testid="bookings-cards-scroll"
            className="space-y-4 md:min-h-0 md:flex-1 app-scroll-region"
          >
            <div className="grid min-w-0 gap-4 md:grid-cols-2">
              {filteredBookings.map((booking) => {
                const status = getStatus(booking);
                const isCancelled = CANCELLED_STATUSES.has(status);
                const canCancel = status === 'REQUESTED' || status === 'PENDING';
                const category =
                  booking.businessCategory ||
                  booking.business?.category ||
                  booking.bookingType;
                const serviceName =
                  booking.service?.serviceName || booking.serviceName || formatLabel(category);
                const guestCount =
                  booking.guestCount ?? booking.requestedDates?.partySize;
                const currency =
                  booking.currency || booking.priceBreakdown?.currency || 'INR';
                const amountMinor =
                  booking.priceBreakdown?.travelerPaysMinor ??
                  booking.priceSnapshotMinor ??
                  0;
                const date = getBookingPeriod(booking);
                const city = booking.business?.city;
                const coverImageUrl = getBookingCoverUrl(booking);

                return (
                  <Card
                    key={booking.id}
                    variant="outlined"
                    padding="none"
                    className={`min-w-0 overflow-hidden transition-opacity ${isCancelled ? 'opacity-80' : ''}`}
                  >
                    <div className="flex min-w-0 items-start gap-3 p-4 sm:p-5">
                      <BookingCardMedia
                        imageUrl={coverImageUrl}
                        alt={serviceName}
                        category={category}
                      />

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Typography
                            variant="body"
                            weight="bold"
                            color="textPrimary"
                            className="min-w-0 truncate"
                          >
                            {booking.businessName || booking.business?.businessName || 'Venue booking'}
                          </Typography>
                          <Badge variant={getStatusVariant(status)} size="sm">
                            {formatLabel(status)}
                          </Badge>
                        </div>
                        <Typography variant="caption" color="textSecondary" className="mt-1 block truncate">
                          {serviceName}
                          {city ? ` · ${city}` : ''}
                        </Typography>
                      </div>

                      <div className="shrink-0 text-right tabular-nums" style={NUMERIC_STYLE}>
                        <Typography variant="overline" color="textTertiary">
                          TOTAL
                        </Typography>
                        <Typography variant="body" weight="bold" color="textPrimary">
                          {formatCurrency(amountMinor / 100, currency)}
                        </Typography>
                      </div>
                    </div>

                    <div
                      className="grid grid-cols-2 gap-4 border-y px-4 py-3.5 sm:grid-cols-3 sm:px-5"
                      style={{
                        borderColor: 'var(--token-semantic-colors-border-subtle)',
                        backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                      }}
                    >
                      <BookingMeta icon="calendar" label="Date" value={date} />
                      <BookingMeta
                        icon="users"
                        label="Guests"
                        value={
                          guestCount
                            ? `${guestCount} ${guestCount === 1 ? 'guest' : 'guests'}`
                            : 'Not specified'
                        }
                      />
                      <BookingMeta
                        icon="credit-card"
                        label="Payment"
                        value={formatPaymentMode(booking.paymentMode)}
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
                      <span
                        className="rounded border px-2 py-0.5 font-mono text-xs font-medium"
                        style={{
                          borderColor: 'var(--token-semantic-colors-border-subtle)',
                          backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                          color: 'var(--token-semantic-colors-text-secondary)',
                        }}
                      >
                        Ref {booking.bookingReference || booking.id.slice(-6)}
                      </span>

                      <div className="flex flex-wrap items-center justify-end gap-2">
                        {canCancel ? (
                          <Button
                            variant="danger"
                            size="sm"
                            isLoading={cancellingId === booking.id && cancelMutation.isPending}
                            onClick={() => handleCancel(booking.id)}
                          >
                            Cancel
                          </Button>
                        ) : null}
                        <Button
                          variant={isCancelled ? 'outline' : 'primary'}
                          size="sm"
                          onClick={() => setSelectedBooking(booking)}
                          rightIcon={<AppIcon name="arrow-right" size={14} />}
                        >
                          {status === 'ACCEPTED' ? 'Review & Checkout' : 'View details'}
                        </Button>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>

            {conversations.length > 0 ? (
              <section className="space-y-3 pt-2">
                <div className="flex items-center justify-between gap-2">
                  <Typography variant="h3" weight="bold" color="textPrimary">
                    Host Conversations ({conversations.length})
                  </Typography>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {conversations.slice(0, 6).map((conv) => (
                    <Card key={conv.id} variant="outlined" padding="md">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <Typography variant="bodySm" weight="bold" color="textPrimary" truncate>
                            {conv.business?.businessName || 'Host Inquiry'}
                          </Typography>
                          {conv.lastMessagePreview ? (
                            <Typography variant="caption" color="textSecondary" truncate>
                              {conv.lastMessagePreview}
                            </Typography>
                          ) : null}
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          {conv.unreadByTraveler > 0 ? (
                            <Badge variant="info" size="sm" label={`${conv.unreadByTraveler} new`} />
                          ) : null}
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              router.push(
                                conv.bookingRequestId
                                  ? `/bookings/${conv.bookingRequestId}`
                                  : `/discover/business/${conv.businessId}`,
                              )
                            }
                          >
                            Open
                          </Button>
                        </div>
                      </div>
                    </Card>
                  ))}
                </div>
              </section>
            ) : null}
          </div>
        )}
      </div>

      {/* Detail Slide-Over Drawer */}
      <Modal
        isOpen={Boolean(selectedBooking)}
        onClose={() => setSelectedBooking(null)}
        title={
          selectedBooking?.businessName ||
          selectedBooking?.business?.businessName ||
          'Booking details'
        }
        description={
          selectedBooking
            ? `Reference ${selectedBooking.bookingReference || selectedBooking.id}`
            : undefined
        }
        size="2xl"
        variant="drawer"
        footer={
          selectedBooking ? (
            <div className="flex w-full flex-wrap justify-end gap-2">
              {CANCELLED_STATUSES.has(getStatus(selectedBooking)) ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const bizId = selectedBooking.businessId;
                    setSelectedBooking(null);
                    router.push(bizId ? `/discover/business/${bizId}` : '/discover');
                  }}
                >
                  Book again
                </Button>
              ) : selectedBooking.reservation?.id ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const reservationId = selectedBooking.reservation?.id;
                    if (reservationId) {
                      setSelectedBooking(null);
                      router.push(`/reservations/${reservationId}`);
                    }
                  }}
                >
                  View reservation pass
                </Button>
              ) : null}
              {getStatus(selectedBooking) === 'REQUESTED' ||
              getStatus(selectedBooking) === 'PENDING' ? (
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => handleCancel(selectedBooking.id)}
                  isLoading={
                    cancellingId === selectedBooking.id && cancelMutation.isPending
                  }
                >
                  Cancel request
                </Button>
              ) : null}
              <Button
                variant="primary"
                size="sm"
                onClick={() => openFullBooking(selectedBooking)}
              >
                {getStatus(selectedBooking) === 'ACCEPTED'
                  ? 'Continue checkout'
                  : 'Open full booking'}
              </Button>
            </div>
          ) : undefined
        }
      >
        {selectedBooking ? (
          <BookingDrawerContent key={selectedBooking.id} booking={selectedBooking} />
        ) : null}
      </Modal>
    </div>
  );
}

function BookingDrawerContent({ booking }: { booking: BookingRequest }) {
  const [showAllAmenities, setShowAllAmenities] = useState(false);
  const [coverError, setCoverError] = useState(false);
  const status = getStatus(booking);
  const isCancelled = CANCELLED_STATUSES.has(status);
  const normalizedCategory = resolveNormalizedCategory(booking);
  const currency =
    booking.priceBreakdown?.currency || booking.currency || 'INR';
  const totalMinor =
    booking.priceBreakdown?.travelerPaysMinor ??
    booking.priceBreakdown?.totalMinor ??
    booking.priceSnapshotMinor;
  const service = booking.service;
  const attributes = getFilteredServiceAttributes(booking, normalizedCategory);
  const amenities = getStringValues(service?.attributes?.amenities);
  const visibleAmenities = showAllAmenities ? amenities : amenities.slice(0, 6);
  const hiddenAmenityCount = Math.max(0, amenities.length - 6);
  const inclusions = getStringValues(service?.attributes?.inclusions);
  const coverImageUrl = getBookingCoverUrl(booking);
  const cancelledTimestamp =
    booking.cancelledAt || booking.declinedAt || booking.rejectedAt || booking.expiredAt;
  const cancelReason =
    booking.cancellationReason || booking.vendorNote || booking.rejectionReason || booking.reason;
  const dateStart =
    booking.checkInDate ||
    booking.requestedDates?.checkIn ||
    booking.requestedDates?.date ||
    booking.startAt ||
    booking.bookingDate;
  const dateEnd =
    booking.checkOutDate ||
    booking.requestedDates?.checkOut ||
    booking.endAt;
  const guestCount =
    booking.guestCount ??
    booking.requestedDates?.partySize ??
    booking.reservation?.partySize;
  const unitsCount =
    booking.unitsCount ??
    booking.requestedDates?.quantity ??
    booking.requestedDates?.unitsCount ??
    booking.reservation?.quantity;
  const address = [
    booking.business?.address,
    booking.business?.city,
    booking.reservation?.businessAddress,
    booking.reservation?.businessCity,
  ]
    .filter(Boolean)
    .filter((value, index, list) => list.indexOf(value) === index)
    .join(', ');
  const history = booking.statusHistory || booking.reservation?.statusHistory || [];

  return (
    <div className="space-y-4">
      {isCancelled ? (
        <div
          role="status"
          className="border px-4 py-3"
          style={{
            borderRadius: 'var(--token-semantic-radii-card)',
            borderColor: 'var(--token-semantic-colors-feedback-error-border)',
            backgroundColor: 'var(--token-semantic-colors-feedback-error-background)',
          }}
        >
          <div className="flex items-start gap-2.5">
            <AppIcon
              name="circle-alert"
              size={16}
              color="var(--token-semantic-colors-feedback-error-text)"
              className="mt-0.5 shrink-0"
            />
            <div className="min-w-0 space-y-0.5">
              <Typography variant="bodySm" weight="bold" color="danger">
                Booking {formatLabel(status)}
                {cancelledTimestamp ? ` · ${formatDateTime(cancelledTimestamp)}` : ''}
              </Typography>
              <Typography variant="caption" color="textSecondary" className="block">
                {cancelReason || 'This reservation is no longer active.'}
              </Typography>
            </div>
          </div>
        </div>
      ) : null}

      <Card variant="outlined" padding="none" className="overflow-hidden">
        {coverImageUrl && !coverError ? (
          <div
            className="h-36 w-full overflow-hidden border-b"
            style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={coverImageUrl}
              alt={service?.serviceName || booking.serviceName || 'Reserved service cover'}
              onError={() => setCoverError(true)}
              className="h-full w-full object-cover"
            />
          </div>
        ) : null}
        <div className="flex flex-wrap items-start justify-between gap-4 p-4">
          <div className="space-y-2">
            <Badge variant={getStatusVariant(status)} size="sm">
              {formatLabel(status)}
            </Badge>
            <div>
              <Typography variant="h2" weight="bold" color="textPrimary">
                {service?.serviceName || booking.serviceName || formatLabel(booking.bookingType)}
              </Typography>
              <Typography variant="caption" color="textSecondary">
                {formatLabel(booking.businessCategory || booking.business?.category || booking.bookingType)}
                {booking.business?.city ? ` · ${booking.business.city}` : ''}
              </Typography>
            </div>
          </div>
          <div className="text-right tabular-nums" style={NUMERIC_STYLE}>
            <Typography variant="overline" color="textTertiary">
              BOOKING TOTAL
            </Typography>
            <Typography variant="h2" weight="bold" color="textPrimary">
              {formatCurrency(totalMinor / 100, currency)}
            </Typography>
            {booking.paymentMode ? (
              <Typography variant="caption" color="textSecondary">
                {formatPaymentMode(booking.paymentMode)}
              </Typography>
            ) : null}
          </div>
        </div>
      </Card>

      <section className="grid gap-3 sm:grid-cols-2" aria-label="Booking summary">
        <Card variant="outlined" padding="md">
          <BookingMeta
            icon="calendar"
            label={booking.bookingType?.toUpperCase() === 'STAY' ? 'Stay dates' : 'Booking date'}
            value={dateStart ? formatDateRange(dateStart, dateEnd) : 'Dates to be confirmed'}
          />
          {booking.requestedDates?.time ? (
            <Typography variant="caption" color="textSecondary" className="mt-2 block">
              Requested time: {booking.requestedDates.time}
            </Typography>
          ) : null}
        </Card>
        <Card variant="outlined" padding="md">
          <BookingMeta
            icon="users"
            label="Party"
            value={
              [
                guestCount !== undefined
                  ? `${guestCount} ${guestCount === 1 ? 'guest' : 'guests'}`
                  : null,
                unitsCount !== undefined
                  ? `${unitsCount} ${unitsCount === 1 ? 'unit' : 'units'}`
                  : null,
              ]
                .filter(Boolean)
                .join(' · ') || 'Not specified'
            }
          />
        </Card>
        <Card variant="outlined" padding="md">
          <BookingMeta
            icon="credit-card"
            label="Payment method"
            value={formatPaymentMode(booking.paymentMode)}
          />
        </Card>
        <Card variant="outlined" padding="md">
          <BookingMeta
            icon="clock"
            label="Requested"
            value={booking.createdAt ? formatDateTime(booking.createdAt) : 'Date unavailable'}
          />
        </Card>
      </section>

      {service ? (
        <Card variant="outlined" padding="md" className="space-y-4">
          <div>
            <Typography variant="h3" weight="bold" color="textPrimary">
              Service details
            </Typography>
            <Typography variant="caption" color="textSecondary">
              {getServiceDetailsSubtitle(booking, normalizedCategory)}
            </Typography>
          </div>

          {attributes.length > 0 ? (
            <dl className="grid gap-2.5 sm:grid-cols-2">
              {attributes.map(([key, value]) => (
                <div
                  key={key}
                  className="border p-3"
                  style={{
                    borderRadius: 'var(--token-semantic-radii-control)',
                    borderColor: 'var(--token-semantic-colors-border-subtle)',
                    backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                  }}
                >
                  <dt>
                    <Typography variant="caption" color="textSecondary">
                      {formatAttributeLabel(key)}
                    </Typography>
                  </dt>
                  <dd>
                    <Typography variant="bodySm" weight="semibold" color="textPrimary">
                      {formatAttributeValue(value)}
                    </Typography>
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}

          {amenities.length > 0 ? (
            <div>
              <Typography variant="overline" weight="bold" color="textTertiary">
                AMENITIES
              </Typography>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {visibleAmenities.map((amenity) => (
                  <span
                    key={amenity}
                    className="inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium"
                    style={{
                      borderColor: 'var(--token-semantic-colors-border-subtle)',
                      backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                      color: 'var(--token-semantic-colors-text-primary)',
                    }}
                  >
                    {amenity}
                  </span>
                ))}
                {hiddenAmenityCount > 0 ? (
                  <button
                    type="button"
                    onClick={() => setShowAllAmenities((prev) => !prev)}
                    className="inline-flex cursor-pointer items-center rounded-full border px-3 py-1 text-xs font-semibold transition-colors"
                    style={{
                      borderColor: 'var(--token-semantic-colors-interaction-primary-default)',
                      backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
                      color: 'var(--token-semantic-colors-interaction-primary-default)',
                    }}
                  >
                    {showAllAmenities ? 'Show less' : `+${hiddenAmenityCount} more`}
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}

          {inclusions.length > 0 ? (
            <div>
              <Typography variant="overline" weight="bold" color="textTertiary">
                INCLUDED
              </Typography>
              <ul className="mt-2 space-y-2">
                {inclusions.map((inclusion) => (
                  <li key={inclusion} className="flex items-start gap-2">
                    <AppIcon
                      name="check-circle"
                      size={15}
                      className="mt-0.5 shrink-0"
                      color="var(--token-semantic-colors-feedback-success)"
                    />
                    <Typography variant="caption" color="textPrimary">
                      {inclusion}
                    </Typography>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </Card>
      ) : null}

      {booking.business || booking.businessName ? (
        <Card variant="outlined" padding="md" className="space-y-3">
          <Typography variant="h3" weight="bold" color="textPrimary">
            Host &amp; location
          </Typography>
          <div className="flex items-start gap-2">
            <AppIcon
              name="map-pin"
              size={16}
              className="mt-0.5 shrink-0"
              color="var(--token-semantic-colors-text-secondary)"
            />
            <div className="min-w-0">
              <Typography variant="bodySm" weight="semibold" color="textPrimary">
                {booking.businessName || booking.business?.businessName || 'Host'}
              </Typography>
              {address ? (
                <Typography variant="caption" color="textSecondary">
                  {address}
                </Typography>
              ) : null}
            </div>
          </div>
          {booking.business?.phone ? (
            <a
              href={`tel:${booking.business.phone}`}
              className="inline-flex items-center gap-2 text-sm font-semibold"
              style={{ color: 'var(--token-semantic-colors-interaction-primary-default)' }}
            >
              <AppIcon name="phone" size={15} />
              {booking.business.phone}
            </a>
          ) : null}
        </Card>
      ) : null}

      <Card variant="outlined" padding="md" className="space-y-3">
        <Typography variant="h3" weight="bold" color="textPrimary">
          Price summary
        </Typography>
        {booking.priceBreakdown ? (
          <div className="space-y-2">
            <PriceRow
              label="Subtotal"
              amountMinor={booking.priceBreakdown.subtotalMinor}
              currency={currency}
            />
            {booking.priceBreakdown.taxMinor > 0 ? (
              <PriceRow
                label="Taxes"
                amountMinor={booking.priceBreakdown.taxMinor}
                currency={currency}
              />
            ) : null}
            {booking.priceBreakdown.discountMinor > 0 ? (
              <PriceRow
                label="Discount"
                amountMinor={-booking.priceBreakdown.discountMinor}
                currency={currency}
              />
            ) : null}
          </div>
        ) : (
          <Typography variant="caption" color="textSecondary">
            The itemized price breakdown was not provided for this booking.
          </Typography>
        )}
        <div
          className="flex items-center justify-between gap-3 border-t pt-3"
          style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
        >
          <Typography variant="body" weight="bold" color="textPrimary">
            Total
          </Typography>
          <Typography
            variant="body"
            weight="bold"
            color="textPrimary"
            className="tabular-nums"
            style={NUMERIC_STYLE}
          >
            {formatCurrency(totalMinor / 100, currency)}
          </Typography>
        </div>
      </Card>

      {booking.travelerNote ||
      booking.notes ||
      booking.cancellationTerms ||
      booking.cancellationReason ? (
        <Card variant="outlined" padding="md" className="space-y-3">
          {booking.travelerNote || booking.notes ? (
            <div>
              <Typography variant="overline" weight="bold" color="textTertiary">
                YOUR NOTES
              </Typography>
              <Typography variant="bodySm" color="textPrimary" className="mt-1">
                {booking.travelerNote || booking.notes}
              </Typography>
            </div>
          ) : null}
          {booking.cancellationTerms ? (
            <div>
              <Typography variant="overline" weight="bold" color="textTertiary">
                CANCELLATION POLICY
              </Typography>
              <Typography variant="caption" color="textPrimary" className="mt-1 block">
                {booking.cancellationTerms}
              </Typography>
            </div>
          ) : null}
          {booking.cancellationReason ? (
            <div>
              <Typography variant="overline" weight="bold" color="textTertiary">
                CANCELLATION REASON
              </Typography>
              <Typography variant="caption" color="textPrimary" className="mt-1 block">
                {booking.cancellationReason}
              </Typography>
            </div>
          ) : null}
        </Card>
      ) : null}

      <Card variant="outlined" padding="md" className="space-y-3">
        <Typography variant="h3" weight="bold" color="textPrimary">
          Booking activity
        </Typography>
        {history.length > 0 ? (
          <ol className="space-y-3">
            {history.map((entry, index) => (
              <li key={`${entry.status}-${entry.timestamp}-${index}`} className="flex gap-3">
                <span
                  className="mt-1 inline-flex h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{
                    backgroundColor:
                      index === history.length - 1
                        ? 'var(--token-semantic-colors-interaction-primary-default)'
                        : 'var(--token-semantic-colors-border-strong)',
                  }}
                />
                <div className="min-w-0">
                  <Typography variant="bodySm" weight="semibold" color="textPrimary">
                    {formatLabel(entry.status)}
                  </Typography>
                  <Typography variant="caption" color="textSecondary">
                    {formatLabel(entry.actor)}
                    {entry.timestamp ? ` · ${formatDateTime(entry.timestamp)}` : ''}
                    {entry.reason ? ` · ${entry.reason}` : ''}
                  </Typography>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <Typography variant="caption" color="textSecondary">
            Requested {booking.createdAt ? formatDateTime(booking.createdAt) : 'date unavailable'}.
          </Typography>
        )}
      </Card>
    </div>
  );
}

function PriceRow({
  label,
  amountMinor,
  currency,
}: {
  label: string;
  amountMinor: number;
  currency: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <Typography variant="caption" color="textSecondary">
        {label}
      </Typography>
      <Typography
        variant="caption"
        color="textPrimary"
        className="tabular-nums"
        style={NUMERIC_STYLE}
      >
        {formatCurrency(amountMinor / 100, currency)}
      </Typography>
    </div>
  );
}// 'use client';

// import React, { useMemo, useState } from 'react';
// import { useRouter } from 'next/navigation';
// import {
//   useCancelBookingRequest,
//   useTravelerBookings,
//   useTravelerConversations,
// } from '@/hooks/useLocal';
// import { formatCurrency, formatDateRange, formatDateTime } from '@/lib/formatters';
// import { HeroHorizonBackdrop } from '@/components/dashboard/DashboardArtwork';
// import { BackgroundPattern } from '@/components/background-patterns';
// import { showConfirmDialog } from '@/stores/dialog.store';
// import { showToast } from '@/stores/toast.store';
// import type { BookingRequest } from '@/types/local.types';
// import { AppIcon, type AppIconName } from '@/design-system/components/AppIcon';
// import { Badge, type BadgeVariant } from '@/design-system/components/Badge';
// import { Button } from '@/design-system/components/Button';
// import { Card } from '@/design-system/components/Card';
// import { EmptyState, RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
// import { Modal } from '@/design-system/components/Modal';
// import { ScrollableTabs } from '@/design-system/components/SegmentedControl';
// import { Typography } from '@/design-system/components/Typography';

// type FilterTab = 'ALL' | 'REQUESTED' | 'ACCEPTED' | 'COMPLETED' | 'CANCELLED';

// const FILTER_TABS: Array<{ key: FilterTab; label: string }> = [
//   { key: 'ALL', label: 'All' },
//   { key: 'REQUESTED', label: 'Requested' },
//   { key: 'ACCEPTED', label: 'Accepted' },
//   { key: 'COMPLETED', label: 'Completed' },
//   { key: 'CANCELLED', label: 'Cancelled' },
// ];

// const CANCELLED_STATUSES = new Set(['CANCELLED', 'DECLINED', 'REJECTED', 'EXPIRED']);

// function getStatus(booking: BookingRequest): string {
//   return String(booking.status || 'REQUESTED').toUpperCase();
// }

// function matchesFilter(status: string, filter: FilterTab): boolean {
//   if (filter === 'ALL') return true;
//   if (filter === 'REQUESTED') return status === 'REQUESTED' || status === 'PENDING';
//   if (filter === 'ACCEPTED') return status === 'ACCEPTED' || status === 'CONFIRMED';
//   if (filter === 'CANCELLED') return CANCELLED_STATUSES.has(status);
//   return status === filter;
// }

// type NormalizedCategory = 'STAY' | 'DINING' | 'TRANSPORT' | 'RENTAL' | 'ACTIVITY' | 'OTHER';

// const CATEGORY_ATTRIBUTE_WHITELIST: Record<Exclude<NormalizedCategory, 'OTHER'>, Set<string>> = {
//   STAY: new Set([
//     'roomtype',
//     'bedtype',
//     'maxguests',
//     'hasac',
//     'floorarea',
//     'viewtype',
//     'checkinout',
//     'checkintime',
//     'checkouttime',
//     'maxcapacity',
//     'roomcount',
//   ]),
//   DINING: new Set([
//     'cuisine',
//     'isveg',
//     'isvegan',
//     'mealperiod',
//     'dietaryoptions',
//     'seatingtype',
//     'maxguests',
//     'maxcapacity',
//   ]),
//   TRANSPORT: new Set([
//     'vehicletype',
//     'transmission',
//     'fueltype',
//     'seatingcapacity',
//     'driverincluded',
//     'luggagecapacity',
//     'maxcapacity',
//   ]),
//   RENTAL: new Set([
//     'vehicletype',
//     'transmission',
//     'fueltype',
//     'seatingcapacity',
//     'depositrequired',
//     'mileage',
//     'maxcapacity',
//   ]),
//   ACTIVITY: new Set([
//     'duration',
//     'grouptype',
//     'difficulty',
//     'language',
//     'maxguests',
//     'maxcapacity',
//     'meetingpoint',
//   ]),
// };

// function resolveNormalizedCategory(booking: BookingRequest): NormalizedCategory {
//   const raw = (
//     booking.businessCategory ||
//     booking.business?.category ||
//     booking.bookingType ||
//     booking.service?.serviceType ||
//     ''
//   )
//     .trim()
//     .toLowerCase();
//   if (!raw) return 'OTHER';
//   if (
//     raw.includes('stay') ||
//     raw.includes('hotel') ||
//     raw.includes('room') ||
//     raw.includes('villa') ||
//     raw.includes('resort') ||
//     raw.includes('hostel')
//   ) {
//     return 'STAY';
//   }
//   if (
//     raw.includes('din') ||
//     raw.includes('rest') ||
//     raw.includes('food') ||
//     raw.includes('cafe') ||
//     raw.includes('table')
//   ) {
//     return 'DINING';
//   }
//   if (raw.includes('cab') || raw.includes('taxi') || raw.includes('trans')) {
//     return 'TRANSPORT';
//   }
//   if (raw.includes('rent') || raw.includes('bike') || raw.includes('car')) {
//     return 'RENTAL';
//   }
//   if (raw.includes('tour') || raw.includes('act') || raw.includes('pack') || raw.includes('exp')) {
//     return 'ACTIVITY';
//   }
//   return 'OTHER';
// }

// function getBookingCoverUrl(booking: BookingRequest): string | null {
//   const attrs = booking.service?.attributes;
//   if (!attrs) return null;
//   const candidate = attrs.imageUrl ?? attrs.imageurl;
//   return typeof candidate === 'string' && candidate.trim().length > 0 ? candidate.trim() : null;
// }

// function getServiceDetailsSubtitle(booking: BookingRequest, category: NormalizedCategory): string {
//   const rawType = booking.service?.serviceType?.trim().toLowerCase();
//   const rawUnit = booking.service?.priceUnit?.trim().toLowerCase();

//   // Prevent leaked dining descriptors ("Table · Per Person") on stay accommodations
//   if (category === 'STAY') {
//     const cleanType = !rawType || rawType === 'table' ? 'Room' : formatLabel(rawType);
//     const cleanUnit =
//       !rawUnit || rawUnit === 'per_person' ? 'Per Night' : formatLabel(rawUnit);
//     return `${cleanType} · ${cleanUnit}`;
//   }

//   return [
//     rawType ? formatLabel(rawType) : 'Reserved service',
//     rawUnit ? formatLabel(rawUnit) : null,
//   ]
//     .filter(Boolean)
//     .join(' · ');
// }

// function getFilteredServiceAttributes(
//   booking: BookingRequest,
//   category: NormalizedCategory,
// ): Array<[string, unknown]> {
//   const excluded = new Set(['amenities', 'inclusions', 'imageurl', 'videourl']);
//   const allowlist = category === 'OTHER' ? null : CATEGORY_ATTRIBUTE_WHITELIST[category];

//   return Object.entries(booking.service?.attributes || {}).filter(([key, value]) => {
//     const lower = key.toLowerCase();
//     if (excluded.has(lower)) return false;
//     if (allowlist && !allowlist.has(lower)) return false;
//     return formatAttributeValue(value) !== null;
//   });
// }

// function BookingCardMedia({
//   imageUrl,
//   alt,
//   category,
// }: {
//   imageUrl: string | null;
//   alt: string;
//   category?: string;
// }) {
//   const [failed, setFailed] = useState(false);

//   if (imageUrl && !failed) {
//     return (
//       /* eslint-disable-next-line @next/next/no-img-element */
//       <img
//         src={imageUrl}
//         alt={alt}
//         loading="lazy"
//         onError={() => setFailed(true)}
//         className="h-11 w-11 shrink-0 rounded-2xl border object-cover"
//         style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
//       />
//     );
//   }

//   return (
//     <span
//       className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl"
//       style={{
//         color: 'var(--token-semantic-colors-interaction-primary-default)',
//         backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
//       }}
//     >
//       <AppIcon name={getCategoryIcon(category)} size={20} />
//     </span>
//   );
// }

// function getStatusVariant(status: string): BadgeVariant {
//   if (['ACCEPTED', 'CONFIRMED', 'COMPLETED'].includes(status)) return 'success';
//   if (CANCELLED_STATUSES.has(status)) return 'danger';
//   if (['REQUESTED', 'PENDING'].includes(status)) return 'warning';
//   return 'neutral';
// }

// function formatLabel(value?: string | null): string {
//   if (!value) return 'Booking';
//   return value
//     .replace(/[_-]+/g, ' ')
//     .toLowerCase()
//     .replace(/\b\w/g, (letter) => letter.toUpperCase());
// }

// function getCategoryIcon(category?: string): AppIconName {
//   const normalized = (category || '').toLowerCase();
//   if (normalized.includes('stay') || normalized.includes('hotel')) return 'hotel';
//   if (normalized.includes('dining') || normalized.includes('food') || normalized.includes('restaurant')) {
//     return 'utensils';
//   }
//   if (normalized.includes('transport') || normalized.includes('ride')) return 'car';
//   if (normalized.includes('tour') || normalized.includes('activity')) return 'compass';
//   return 'ticket';
// }

// function getBookingPeriod(booking: BookingRequest): string {
//   const start =
//     booking.checkInDate ||
//     booking.requestedDates?.checkIn ||
//     booking.requestedDates?.date ||
//     booking.startAt ||
//     booking.bookingDate;
//   const end =
//     booking.checkOutDate ||
//     booking.requestedDates?.checkOut ||
//     booking.endAt;
//   return start ? formatDateRange(start, end) : 'Dates to be confirmed';
// }

// function formatPaymentMode(mode?: string): string {
//   if (mode === 'PAY_AT_HOST') return 'Pay at venue';
//   if (mode === 'ONLINE_ESCROW') return 'Protected online payment';
//   return 'Payment method not selected';
// }

// function formatAttributeLabel(key: string): string {
//   const labels: Record<string, string> = {
//     hasAc: 'Air conditioning',
//     isVeg: 'Vegetarian',
//     bedType: 'Bed type',
//     maxGuests: 'Maximum guests',
//     roomType: 'Room type',
//     viewType: 'View',
//     floorArea: 'Floor area',
//     mealPeriod: 'Meal period',
//   };
//   return labels[key] || formatLabel(key);
// }

// function formatAttributeValue(value: unknown): string | null {
//   if (typeof value === 'string') return value.trim() || null;
//   if (typeof value === 'number' && Number.isFinite(value)) return value.toLocaleString();
//   if (typeof value === 'boolean') return value ? 'Yes' : 'No';
//   if (Array.isArray(value) && value.every((item) => typeof item === 'string')) {
//     return value.join(', ');
//   }
//   return null;
// }

// function getStringValues(value: unknown): string[] {
//   return Array.isArray(value)
//     ? value.filter((item): item is string => typeof item === 'string')
//     : [];
// }

// function BookingMeta({
//   icon,
//   label,
//   value,
// }: {
//   icon: AppIconName;
//   label: string;
//   value: string;
// }) {
//   return (
//     <div className="flex min-w-0 items-start gap-2.5">
//       <AppIcon
//         name={icon}
//         size={15}
//         color="var(--token-semantic-colors-text-secondary)"
//       />
//       <div className="min-w-0">
//         <Typography variant="caption" color="textSecondary">
//           {label}
//         </Typography>
//         <Typography variant="body" weight="semibold" color="textPrimary" className="break-words">
//           {value}
//         </Typography>
//       </div>
//     </div>
//   );
// }

// export default function BookingsPage() {
//   const router = useRouter();
//   const [activeTab, setActiveTab] = useState<FilterTab>('ALL');
//   const [selectedBooking, setSelectedBooking] = useState<BookingRequest | null>(null);
//   const { data: bookings = [], isLoading, isError, refetch } = useTravelerBookings();
//   const { data: conversations = [] } = useTravelerConversations();
//   const cancelMutation = useCancelBookingRequest();

//   const filteredBookings = useMemo(
//     () => bookings.filter((booking) => booking && matchesFilter(getStatus(booking), activeTab)),
//     [bookings, activeTab],
//   );

//   const filterTabs = useMemo(
//     () =>
//       FILTER_TABS.map((tab) => ({
//         ...tab,
//         count:
//           tab.key === 'ALL'
//             ? bookings.length
//             : bookings.filter((booking) => matchesFilter(getStatus(booking), tab.key)).length,
//       })),
//     [bookings],
//   );

//   const awaitingCount = bookings.filter((booking) =>
//     ['REQUESTED', 'PENDING'].includes(getStatus(booking)),
//   ).length;
//   const confirmedCount = bookings.filter((booking) =>
//     ['ACCEPTED', 'CONFIRMED'].includes(getStatus(booking)),
//   ).length;

//   const handleCancel = (requestId: string) => {
//     showConfirmDialog({
//       title: 'Cancel Booking Request?',
//       message: 'This withdraws your reservation request from the host.',
//       confirmLabel: 'Cancel Booking',
//       destructive: true,
//       onConfirm: () => {
//         cancelMutation.mutate(requestId, {
//           onSuccess: () => {
//             showToast.info('Cancelled', 'Booking request cancelled.');
//             setSelectedBooking((current) => (current?.id === requestId ? null : current));
//           },
//           onError: (error) => {
//             showToast.error(
//               'Could not cancel booking',
//               error instanceof Error ? error.message : 'Please try again.',
//             );
//           },
//         });
//       },
//     });
//   };

//   const openFullBooking = (booking: BookingRequest) => {
//     setSelectedBooking(null);
//     router.push(`/bookings/${booking.id}`);
//   };

//   return (
//     <div className="w-full min-w-0 space-y-5">
//       <section
//         className="relative isolate overflow-hidden border px-4 py-4 sm:px-6 sm:py-5"
//         style={{
//           borderRadius: 'var(--token-semantic-radii-card)',
//           backgroundColor:
//             'color-mix(in oklab, var(--token-semantic-colors-surface-raised) 90%, transparent)',
//           borderColor: 'var(--token-semantic-colors-border-subtle)',
//           boxShadow: 'var(--token-semantic-shadows-card)',
//         }}
//       >
//         <HeroHorizonBackdrop />
//         <BackgroundPattern
//           variant="hero"
//           density="subtle"
//           className="absolute inset-0 z-0"
//         />
//         <header className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
//           <div className="min-w-0">
//             <Typography
//               variant="caption"
//               weight="semibold"
//               style={{ color: 'var(--token-semantic-colors-interaction-primary-default)' }}
//             >
//               YOUR TRAVEL
//             </Typography>
//             <Typography variant="h1" weight="bold" color="textPrimary" className="mt-1">
//               Bookings & reservations
//             </Typography>
//             <Typography variant="body" color="textSecondary" className="mt-1">
//               Keep your plans, host updates, and reservation details together.
//             </Typography>
//           </div>
//           <Button
//             variant="outline"
//             size="sm"
//             onClick={() => router.push('/discover')}
//             leftIcon={<AppIcon name="compass" size={16} />}
//             className="self-start sm:self-auto"
//             style={{ borderRadius: 'var(--token-semantic-radii-pill)' }}
//           >
//             Explore venues
//           </Button>
//         </header>
//       </section>

//       <section aria-label="Booking overview" className="grid gap-3 sm:grid-cols-3">
//         {[
//           { label: 'Total bookings', count: bookings.length, icon: 'calendar' as const },
//           { label: 'Awaiting host', count: awaitingCount, icon: 'clock' as const },
//           { label: 'Confirmed', count: confirmedCount, icon: 'check-circle' as const },
//         ].map((item) => (
//           <Card key={item.label} variant="medium" padding="md">
//             <div className="flex items-center justify-between gap-3">
//               <div>
//                 <Typography variant="caption" color="textSecondary">
//                   {item.label}
//                 </Typography>
//                 <Typography variant="h2" weight="bold" color="textPrimary" className="mt-1">
//                   {item.count.toLocaleString()}
//                 </Typography>
//               </div>
//               <span
//                 className="inline-flex h-10 w-10 items-center justify-center rounded-xl"
//                 style={{
//                   color: 'var(--token-semantic-colors-interaction-primary-default)',
//                   backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
//                 }}
//               >
//                 <AppIcon name={item.icon} size={19} />
//               </span>
//             </div>
//           </Card>
//         ))}
//       </section>

//       <section className="space-y-4">
//         <Card variant="medium" padding="md" className="space-y-3">
//           <div>
//             <Typography variant="h3" weight="bold" color="textPrimary">
//               Your reservations
//             </Typography>
//             <Typography variant="caption" color="textSecondary">
//               Select a booking to see its complete details and activity.
//             </Typography>
//           </div>

//           <ScrollableTabs<FilterTab>
//             tabs={filterTabs}
//             activeKey={activeTab}
//             onChange={setActiveTab}
//             size="sm"
//             ariaLabel="Filter bookings by status"
//           />
//         </Card>

//         {isLoading && bookings.length === 0 ? (
//           <div className="grid gap-4 xl:grid-cols-2">
//             <Skeleton height={228} />
//             <Skeleton height={228} />
//             <Skeleton height={228} />
//             <Skeleton height={228} />
//           </div>
//         ) : isError && bookings.length === 0 ? (
//           <RetryErrorState
//             title="Unable to load bookings"
//             message="Could not retrieve your booking requests."
//             onRetry={() => void refetch()}
//           />
//         ) : filteredBookings.length === 0 ? (
//           <Card variant="outlined" padding="lg">
//             <EmptyState
//               icon="calendar"
//               title={activeTab === 'ALL' ? 'No bookings yet' : `No ${activeTab.toLowerCase()} bookings`}
//               description="Your stays, dining reservations, and tours will appear here once requested."
//               actionLabel="Explore venues"
//               onAction={() => router.push('/discover')}
//             />
//           </Card>
//         ) : (
//           <div className="grid min-w-0 gap-4 xl:grid-cols-2">
//             {filteredBookings.map((booking) => {
//               const status = getStatus(booking);
//               const isCancelled = CANCELLED_STATUSES.has(status);
//               const canCancel = status === 'REQUESTED' || status === 'PENDING';
//               const category =
//                 booking.businessCategory ||
//                 booking.business?.category ||
//                 booking.bookingType;
//               const serviceName =
//                 booking.service?.serviceName || booking.serviceName || formatLabel(category);
//               const guestCount =
//                 booking.guestCount ?? booking.requestedDates?.partySize;
//               const currency =
//                 booking.currency || booking.priceBreakdown?.currency || 'INR';
//               const amountMinor =
//                 booking.priceBreakdown?.travelerPaysMinor ??
//                 booking.priceSnapshotMinor ??
//                 0;
//               const date = getBookingPeriod(booking);
//               const city = booking.business?.city;
//               const coverImageUrl = getBookingCoverUrl(booking);

//               return (
//                 <Card
//                   key={booking.id}
//                   variant="medium"
//                   padding="none"
//                   className={`min-w-0 overflow-hidden transition-opacity ${isCancelled ? 'opacity-80' : ''}`}
//                 >
//                   <div className="flex min-w-0 items-start gap-3 p-4 sm:p-5">
//                     <BookingCardMedia
//                       imageUrl={coverImageUrl}
//                       alt={serviceName}
//                       category={category}
//                     />

//                     <div className="min-w-0 flex-1">
//                       <div className="flex flex-wrap items-center gap-2">
//                         <Typography
//                           variant="body"
//                           weight="bold"
//                           color="textPrimary"
//                           className="min-w-0"
//                         >
//                           {booking.businessName || booking.business?.businessName || 'Venue booking'}
//                         </Typography>
//                         <Badge variant={getStatusVariant(status)} size="sm">
//                           {formatLabel(status)}
//                         </Badge>
//                       </div>
//                       <Typography variant="caption" color="textSecondary" className="mt-1 block">
//                         {serviceName}
//                         {city ? ` · ${city}` : ''}
//                       </Typography>
//                     </div>

//                     <div className="shrink-0 text-right">
//                       <Typography variant="caption" color="textSecondary">
//                         TOTAL
//                       </Typography>
//                       <Typography variant="body" weight="bold" color="textPrimary" className="tabular-nums">
//                         {formatCurrency(amountMinor / 100, currency)}
//                       </Typography>
//                     </div>
//                   </div>

//                   <div
//                     className="grid grid-cols-2 gap-4 border-y px-4 py-4 sm:grid-cols-3 sm:px-5"
//                     style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
//                   >
//                     <BookingMeta icon="calendar" label="Date" value={date} />
//                     <BookingMeta
//                       icon="users"
//                       label="Guests"
//                       value={guestCount ? `${guestCount} ${guestCount === 1 ? 'guest' : 'guests'}` : 'Not specified'}
//                     />
//                     <BookingMeta
//                       icon="credit-card"
//                       label="Payment"
//                       value={formatPaymentMode(booking.paymentMode)}
//                     />
//                   </div>

//                   <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
//                     <Typography variant="caption" color="textSecondary" className="font-mono">
//                       Ref {booking.bookingReference || booking.id.slice(-6)}
//                     </Typography>
//                     <div className="flex flex-wrap items-center justify-end gap-2">
//                       {canCancel ? (
//                         <Button
//                           variant="danger"
//                           size="sm"
//                           onClick={() => handleCancel(booking.id)}
//                         >
//                           Cancel
//                         </Button>
//                       ) : null}
//                       <Button
//                         variant={isCancelled ? 'outline' : 'primary'}
//                         size="sm"
//                         onClick={() => setSelectedBooking(booking)}
//                         leftIcon={<AppIcon name="arrow-right" size={14} />}
//                       >
//                         View details
//                       </Button>
//                     </div>
//                   </div>
//                 </Card>
//               );
//             })}
//           </div>
//         )}
//       </section>

//       {conversations.length > 0 && (
//         <section className="space-y-3">
//           <div className="flex items-center justify-between gap-2">
//             <Typography variant="h3" weight="bold" color="textPrimary">
//               Host Conversations ({conversations.length})
//             </Typography>
//           </div>
//           <div className="grid gap-3 sm:grid-cols-2">
//             {conversations.slice(0, 6).map((conv) => (
//               <Card key={conv.id} variant="outlined" padding="md">
//                 <div className="flex items-center justify-between gap-3">
//                   <div className="min-w-0">
//                     <Typography variant="bodySm" weight="bold" color="textPrimary" truncate>
//                       {conv.business?.businessName || 'Host Inquiry'}
//                     </Typography>
//                     {conv.lastMessagePreview ? (
//                       <Typography variant="caption" color="textSecondary" truncate>
//                         {conv.lastMessagePreview}
//                       </Typography>
//                     ) : null}
//                   </div>
//                   <div className="flex items-center gap-2 shrink-0">
//                     {conv.unreadByTraveler > 0 && (
//                       <Badge variant="info" size="sm" label={`${conv.unreadByTraveler} new`} />
//                     )}
//                     <Button
//                       variant="outline"
//                       size="sm"
//                       onClick={() =>
//                         router.push(
//                           conv.bookingRequestId
//                             ? `/bookings/${conv.bookingRequestId}`
//                             : `/discover/business/${conv.businessId}`,
//                         )
//                       }
//                     >
//                       Open
//                     </Button>
//                   </div>
//                 </div>
//               </Card>
//             ))}
//           </div>
//         </section>
//       )}

//       <Modal
//         isOpen={Boolean(selectedBooking)}
//         onClose={() => setSelectedBooking(null)}
//         title={
//           selectedBooking?.businessName ||
//           selectedBooking?.business?.businessName ||
//           'Booking details'
//         }
//         description={
//           selectedBooking
//             ? `Reference ${selectedBooking.bookingReference || selectedBooking.id}`
//             : undefined
//         }
//         size="2xl"
//         variant="drawer"
//         footer={
//           selectedBooking ? (
//             <div className="flex w-full flex-wrap justify-end gap-2">
//               {CANCELLED_STATUSES.has(getStatus(selectedBooking)) ? (
//                 <Button
//                   variant="outline"
//                   size="sm"
//                   onClick={() => {
//                     const bizId = selectedBooking.businessId;
//                     setSelectedBooking(null);
//                     router.push(bizId ? `/discover/business/${bizId}` : '/discover');
//                   }}
//                 >
//                   Book again
//                 </Button>
//               ) : selectedBooking.reservation?.id ? (
//                 <Button
//                   variant="outline"
//                   size="sm"
//                   onClick={() => {
//                     const reservationId = selectedBooking.reservation?.id;
//                     if (reservationId) {
//                       setSelectedBooking(null);
//                       router.push(`/reservations/${reservationId}`);
//                     }
//                   }}
//                 >
//                   View reservation pass
//                 </Button>
//               ) : null}
//               {getStatus(selectedBooking) === 'REQUESTED' ||
//               getStatus(selectedBooking) === 'PENDING' ? (
//                 <Button
//                   variant="danger"
//                   size="sm"
//                   onClick={() => handleCancel(selectedBooking.id)}
//                   isLoading={cancelMutation.isPending}
//                 >
//                   Cancel request
//                 </Button>
//               ) : null}
//               <Button
//                 variant="primary"
//                 size="sm"
//                 onClick={() => openFullBooking(selectedBooking)}
//               >
//                 {getStatus(selectedBooking) === 'ACCEPTED'
//                   ? 'Continue checkout'
//                   : 'Open full booking'}
//               </Button>
//             </div>
//           ) : undefined
//         }
//       >
//         {selectedBooking ? (
//           <BookingDrawerContent key={selectedBooking.id} booking={selectedBooking} />
//         ) : null}
//       </Modal>
//     </div>
//   );
// }

// function BookingDrawerContent({ booking }: { booking: BookingRequest }) {
//   const [showAllAmenities, setShowAllAmenities] = useState(false);
//   const [coverError, setCoverError] = useState(false);
//   const status = getStatus(booking);
//   const isCancelled = CANCELLED_STATUSES.has(status);
//   const normalizedCategory = resolveNormalizedCategory(booking);
//   const currency =
//     booking.priceBreakdown?.currency || booking.currency || 'INR';
//   const totalMinor =
//     booking.priceBreakdown?.travelerPaysMinor ??
//     booking.priceBreakdown?.totalMinor ??
//     booking.priceSnapshotMinor;
//   const service = booking.service;
//   const attributes = getFilteredServiceAttributes(booking, normalizedCategory);
//   const amenities = getStringValues(service?.attributes?.amenities);
//   const visibleAmenities = showAllAmenities ? amenities : amenities.slice(0, 6);
//   const hiddenAmenityCount = Math.max(0, amenities.length - 6);
//   const inclusions = getStringValues(service?.attributes?.inclusions);
//   const coverImageUrl = getBookingCoverUrl(booking);
//   const cancelledTimestamp =
//     booking.cancelledAt || booking.declinedAt || booking.rejectedAt || booking.expiredAt;
//   const cancelReason =
//     booking.cancellationReason || booking.vendorNote || booking.rejectionReason || booking.reason;
//   const dateStart =
//     booking.checkInDate ||
//     booking.requestedDates?.checkIn ||
//     booking.requestedDates?.date ||
//     booking.startAt ||
//     booking.bookingDate;
//   const dateEnd =
//     booking.checkOutDate ||
//     booking.requestedDates?.checkOut ||
//     booking.endAt;
//   const guestCount =
//     booking.guestCount ??
//     booking.requestedDates?.partySize ??
//     booking.reservation?.partySize;
//   const unitsCount =
//     booking.unitsCount ??
//     booking.requestedDates?.quantity ??
//     booking.requestedDates?.unitsCount ??
//     booking.reservation?.quantity;
//   const address = [
//     booking.business?.address,
//     booking.business?.city,
//     booking.reservation?.businessAddress,
//     booking.reservation?.businessCity,
//   ]
//     .filter(Boolean)
//     .filter((value, index, list) => list.indexOf(value) === index)
//     .join(', ');
//   const history = booking.statusHistory || booking.reservation?.statusHistory || [];

//   return (
//     <div className="space-y-4">
//       {isCancelled ? (
//         <div
//           role="status"
//           className="rounded-2xl border px-4 py-3"
//           style={{
//             borderColor: 'color-mix(in oklab, var(--token-semantic-colors-negative) 32%, transparent)',
//             backgroundColor: 'color-mix(in oklab, var(--token-semantic-colors-negative) 8%, var(--token-semantic-colors-surface-raised))',
//           }}
//         >
//           <div className="flex items-start gap-2.5">
//             <AppIcon
//               name="alert-circle"
//               size={16}
//               color="var(--token-semantic-colors-negative)"
//               className="mt-0.5 shrink-0"
//             />
//             <div className="min-w-0 space-y-0.5">
//               <Typography variant="bodySm" weight="bold" color="danger">
//                 Booking {formatLabel(status)}
//                 {cancelledTimestamp ? ` · ${formatDateTime(cancelledTimestamp)}` : ''}
//               </Typography>
//               <Typography variant="caption" color="textSecondary" className="block">
//                 {cancelReason || 'This reservation is no longer active.'}
//               </Typography>
//             </div>
//           </div>
//         </div>
//       ) : null}

//       <Card variant="outlined" padding="none" className="overflow-hidden">
//         {coverImageUrl && !coverError ? (
//           <div className="h-36 w-full overflow-hidden border-b" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
//             {/* eslint-disable-next-line @next/next/no-img-element */}
//             <img
//               src={coverImageUrl}
//               alt={service?.serviceName || booking.serviceName || 'Reserved service cover'}
//               onError={() => setCoverError(true)}
//               className="h-full w-full object-cover"
//             />
//           </div>
//         ) : null}
//         <div className="flex flex-wrap items-start justify-between gap-4 p-4">
//           <div className="space-y-2">
//             <Badge variant={getStatusVariant(status)} size="sm">
//               {formatLabel(status)}
//             </Badge>
//             <div>
//               <Typography variant="h2" weight="bold" color="textPrimary">
//                 {service?.serviceName || booking.serviceName || formatLabel(booking.bookingType)}
//               </Typography>
//               <Typography variant="caption" color="textSecondary">
//                 {formatLabel(booking.businessCategory || booking.business?.category || booking.bookingType)}
//                 {booking.business?.city ? ` · ${booking.business.city}` : ''}
//               </Typography>
//             </div>
//           </div>
//           <div className="text-right">
//             <Typography variant="caption" color="textSecondary">
//               BOOKING TOTAL
//             </Typography>
//             <Typography variant="h2" weight="bold" color="textPrimary" className="tabular-nums">
//               {formatCurrency(totalMinor / 100, currency)}
//             </Typography>
//             {booking.paymentMode ? (
//               <Typography variant="caption" color="textSecondary">
//                 {formatPaymentMode(booking.paymentMode)}
//               </Typography>
//             ) : null}
//           </div>
//         </div>
//       </Card>

//       <section className="grid gap-3 sm:grid-cols-2" aria-label="Booking summary">
//         <Card variant="outlined" padding="md">
//           <BookingMeta
//             icon="calendar"
//             label={booking.bookingType?.toUpperCase() === 'STAY' ? 'Stay dates' : 'Booking date'}
//             value={dateStart ? formatDateRange(dateStart, dateEnd) : 'Dates to be confirmed'}
//           />
//           {booking.requestedDates?.time ? (
//             <Typography variant="caption" color="textSecondary" className="mt-2 block">
//               Requested time: {booking.requestedDates.time}
//             </Typography>
//           ) : null}
//         </Card>
//         <Card variant="outlined" padding="md">
//           <BookingMeta
//             icon="users"
//             label="Party"
//             value={[
//               guestCount !== undefined
//                 ? `${guestCount} ${guestCount === 1 ? 'guest' : 'guests'}`
//                 : null,
//               unitsCount !== undefined
//                 ? `${unitsCount} ${unitsCount === 1 ? 'unit' : 'units'}`
//                 : null,
//             ]
//               .filter(Boolean)
//               .join(' · ') || 'Not specified'}
//           />
//         </Card>
//         <Card variant="outlined" padding="md">
//           <BookingMeta
//             icon="credit-card"
//             label="Payment method"
//             value={formatPaymentMode(booking.paymentMode)}
//           />
//         </Card>
//         <Card variant="outlined" padding="md">
//           <BookingMeta
//             icon="clock"
//             label="Requested"
//             value={booking.createdAt ? formatDateTime(booking.createdAt) : 'Date unavailable'}
//           />
//         </Card>
//       </section>

//       {service ? (
//         <Card variant="outlined" padding="md" className="space-y-4">
//           <div>
//             <Typography variant="h3" weight="bold" color="textPrimary">
//               Service details
//             </Typography>
//             <Typography variant="caption" color="textSecondary">
//               {getServiceDetailsSubtitle(booking, normalizedCategory)}
//             </Typography>
//           </div>

//           {attributes.length > 0 ? (
//             <dl className="grid gap-3 sm:grid-cols-2">
//               {attributes.map(([key, value]) => (
//                 <div
//                   key={key}
//                   className="rounded-xl p-3"
//                   style={{ backgroundColor: 'var(--token-semantic-colors-surface-sunken)' }}
//                 >
//                   <dt>
//                     <Typography variant="caption" color="textSecondary">
//                       {formatAttributeLabel(key)}
//                     </Typography>
//                   </dt>
//                   <dd>
//                     <Typography variant="body" weight="semibold" color="textPrimary">
//                       {formatAttributeValue(value)}
//                     </Typography>
//                   </dd>
//                 </div>
//               ))}
//             </dl>
//           ) : null}

//           {amenities.length > 0 ? (
//             <div>
//               <Typography variant="caption" weight="semibold" color="textSecondary">
//                 AMENITIES
//               </Typography>
//               <div className="mt-2.5 flex flex-wrap gap-2">
//                 {visibleAmenities.map((amenity) => (
//                   <span
//                     key={amenity}
//                     className="inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium"
//                     style={{
//                       borderColor: 'var(--token-semantic-colors-border-subtle)',
//                       backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
//                       color: 'var(--token-semantic-colors-text-primary)',
//                     }}
//                   >
//                     {amenity}
//                   </span>
//                 ))}
//                 {hiddenAmenityCount > 0 && (
//                   <button
//                     type="button"
//                     onClick={() => setShowAllAmenities((prev) => !prev)}
//                     className="inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold cursor-pointer transition-colors"
//                     style={{
//                       borderColor: 'var(--token-semantic-colors-interaction-primary-default)',
//                       backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
//                       color: 'var(--token-semantic-colors-interaction-primary-default)',
//                     }}
//                   >
//                     {showAllAmenities ? 'Show less' : `+${hiddenAmenityCount} more`}
//                   </button>
//                 )}
//               </div>
//             </div>
//           ) : null}

//           {inclusions.length > 0 ? (
//             <div>
//               <Typography variant="caption" weight="semibold" color="textSecondary">
//                 INCLUDED
//               </Typography>
//               <ul className="mt-2 space-y-2">
//                 {inclusions.map((inclusion) => (
//                   <li key={inclusion} className="flex items-start gap-2">
//                     <AppIcon
//                       name="check-circle"
//                       size={15}
//                       color="var(--token-semantic-colors-feedback-success)"
//                     />
//                     <Typography variant="caption" color="textPrimary">
//                       {inclusion}
//                     </Typography>
//                   </li>
//                 ))}
//               </ul>
//             </div>
//           ) : null}
//         </Card>
//       ) : null}

//       {booking.business || booking.businessName ? (
//         <Card variant="outlined" padding="md" className="space-y-3">
//           <Typography variant="h3" weight="bold" color="textPrimary">
//             Host & location
//           </Typography>
//           <div className="flex items-start gap-2">
//             <AppIcon name="map-pin" size={16} color="var(--token-semantic-colors-text-secondary)" />
//             <div className="min-w-0">
//               <Typography variant="body" weight="semibold" color="textPrimary">
//                 {booking.businessName || booking.business?.businessName || 'Host'}
//               </Typography>
//               {address ? (
//                 <Typography variant="caption" color="textSecondary">
//                   {address}
//                 </Typography>
//               ) : null}
//             </div>
//           </div>
//           {booking.business?.phone ? (
//             <a
//               href={`tel:${booking.business.phone}`}
//               className="inline-flex items-center gap-2 text-sm font-semibold"
//               style={{ color: 'var(--token-semantic-colors-interaction-primary-default)' }}
//             >
//               <AppIcon name="phone" size={15} />
//               {booking.business.phone}
//             </a>
//           ) : null}
//         </Card>
//       ) : null}

//       <Card variant="outlined" padding="md" className="space-y-3">
//         <Typography variant="h3" weight="bold" color="textPrimary">
//           Price summary
//         </Typography>
//         {booking.priceBreakdown ? (
//           <div className="space-y-2">
//             <PriceRow
//               label="Subtotal"
//               amountMinor={booking.priceBreakdown.subtotalMinor}
//               currency={currency}
//             />
//             {booking.priceBreakdown.taxMinor > 0 ? (
//               <PriceRow
//                 label="Taxes"
//                 amountMinor={booking.priceBreakdown.taxMinor}
//                 currency={currency}
//               />
//             ) : null}
//             {booking.priceBreakdown.discountMinor > 0 ? (
//               <PriceRow
//                 label="Discount"
//                 amountMinor={-booking.priceBreakdown.discountMinor}
//                 currency={currency}
//               />
//             ) : null}
//           </div>
//         ) : (
//           <Typography variant="caption" color="textSecondary">
//             The itemized price breakdown was not provided for this booking.
//           </Typography>
//         )}
//         <div
//           className="flex items-center justify-between gap-3 border-t pt-3"
//           style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
//         >
//           <Typography variant="body" weight="bold" color="textPrimary">
//             Total
//           </Typography>
//           <Typography variant="body" weight="bold" color="textPrimary" className="tabular-nums">
//             {formatCurrency(totalMinor / 100, currency)}
//           </Typography>
//         </div>
//       </Card>

//       {booking.travelerNote || booking.notes || booking.cancellationTerms || booking.cancellationReason ? (
//         <Card variant="outlined" padding="md" className="space-y-3">
//           {booking.travelerNote || booking.notes ? (
//             <div>
//               <Typography variant="caption" weight="semibold" color="textSecondary">
//                 YOUR NOTES
//               </Typography>
//               <Typography variant="body" color="textPrimary" className="mt-1">
//                 {booking.travelerNote || booking.notes}
//               </Typography>
//             </div>
//           ) : null}
//           {booking.cancellationTerms ? (
//             <div>
//               <Typography variant="caption" weight="semibold" color="textSecondary">
//                 CANCELLATION POLICY
//               </Typography>
//               <Typography variant="caption" color="textPrimary" className="mt-1 block">
//                 {booking.cancellationTerms}
//               </Typography>
//             </div>
//           ) : null}
//           {booking.cancellationReason ? (
//             <div>
//               <Typography variant="caption" weight="semibold" color="textSecondary">
//                 CANCELLATION REASON
//               </Typography>
//               <Typography variant="caption" color="textPrimary" className="mt-1 block">
//                 {booking.cancellationReason}
//               </Typography>
//             </div>
//           ) : null}
//         </Card>
//       ) : null}

//       <Card variant="outlined" padding="md" className="space-y-3">
//         <Typography variant="h3" weight="bold" color="textPrimary">
//           Booking activity
//         </Typography>
//         {history.length > 0 ? (
//           <ol className="space-y-3">
//             {history.map((entry, index) => (
//               <li key={`${entry.status}-${entry.timestamp}-${index}`} className="flex gap-3">
//                 <span
//                   className="mt-1 inline-flex h-2.5 w-2.5 shrink-0 rounded-full"
//                   style={{
//                     backgroundColor:
//                       index === history.length - 1
//                         ? 'var(--token-semantic-colors-interaction-primary-default)'
//                         : 'var(--token-semantic-colors-border-strong)',
//                   }}
//                 />
//                 <div className="min-w-0">
//                   <Typography variant="body" weight="semibold" color="textPrimary">
//                     {formatLabel(entry.status)}
//                   </Typography>
//                   <Typography variant="caption" color="textSecondary">
//                     {formatLabel(entry.actor)}
//                     {entry.timestamp ? ` · ${formatDateTime(entry.timestamp)}` : ''}
//                     {entry.reason ? ` · ${entry.reason}` : ''}
//                   </Typography>
//                 </div>
//               </li>
//             ))}
//           </ol>
//         ) : (
//           <Typography variant="caption" color="textSecondary">
//             Requested {booking.createdAt ? formatDateTime(booking.createdAt) : 'date unavailable'}.
//           </Typography>
//         )}
//       </Card>
//     </div>
//   );
// }

// function PriceRow({
//   label,
//   amountMinor,
//   currency,
// }: {
//   label: string;
//   amountMinor: number;
//   currency: string;
// }) {
//   return (
//     <div className="flex items-center justify-between gap-3">
//       <Typography variant="caption" color="textSecondary">
//         {label}
//       </Typography>
//       <Typography variant="caption" color="textPrimary" className="tabular-nums">
//         {formatCurrency(amountMinor / 100, currency)}
//       </Typography>
//     </div>
//   );
// }
