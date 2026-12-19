'use client';

import React, { useMemo, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { localAdminApi } from '@/api/admin';
import { BusinessDetailDrawer } from '@/features/vendor/BusinessDetailDrawer';
import { useDebouncedValue } from '@/hooks/useDebounce';
import { useAdminOverview } from '@/hooks/useLocal';
import { formatMinorCurrency } from '@/lib/formatters';
import type { BookingRequest } from '@/types/local.types';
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
import { KpiStrip, type KpiStripItem } from '@/design-system/components/StatCard';
import { Typography } from '@/design-system/components/Typography';

type BookingFilter = 'ALL' | 'REQUESTED' | 'ACCEPTED' | 'DECLINED';

function normalizeStatus(status?: string): 'ACCEPTED' | 'REQUESTED' | 'DECLINED' {
  const normalized = String(status || '').toUpperCase();
  if (normalized === 'ACCEPTED' || normalized === 'CONFIRMED' || normalized === 'COMPLETED') {
    return 'ACCEPTED';
  }
  if (normalized === 'DECLINED' || normalized === 'REJECTED' || normalized === 'CANCELLED') {
    return 'DECLINED';
  }
  return 'REQUESTED';
}

function statusLabel(status?: string): string {
  return String(status || 'REQUESTED').replaceAll('_', ' ').toUpperCase();
}

function getBookingDate(booking: BookingRequest): string | null {
  const value =
    booking.bookingDate ||
    booking.checkInDate ||
    booking.requestedDates?.checkIn ||
    booking.startAt ||
    null;
  return value && !Number.isNaN(new Date(value).getTime()) ? value : null;
}

function formatShortDate(value?: string | null): string {
  if (!value || Number.isNaN(new Date(value).getTime())) return '—';
  return new Date(value).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatPrice(booking: BookingRequest): string {
  return formatMinorCurrency(booking.priceSnapshotMinor ?? 0, booking.currency || 'INR');
}

export default function AdminBookingsPage() {
  const [filter, setFilter] = useState<BookingFilter>('ALL');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search.trim(), 250);
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const overviewQuery = useAdminOverview();
  const overview = overviewQuery.data?.data;

  const bookingsQuery = useQuery({
    queryKey: ['admin', 'bookings', { page, filter, debouncedSearch }],
    queryFn: ({ signal }) =>
      localAdminApi.getBookingQueue({
        page,
        limit: 20,
        view: 'summary',
        status: filter === 'ALL' ? undefined : filter.toLowerCase(),
        search: debouncedSearch || undefined,
        signal,
      }),
    placeholderData: keepPreviousData,
  });

  const detailQuery = useQuery({
    queryKey: ['admin', 'bookingDetail', selectedId || ''],
    queryFn: async ({ signal }) => {
      if (!selectedId) return null;
      const res = await localAdminApi.getBookingById(selectedId, signal);
      return res.data ?? null;
    },
    enabled: Boolean(selectedId),
  });

  const bookings = useMemo(() => bookingsQuery.data?.data ?? [], [bookingsQuery.data?.data]);
  const pagination = bookingsQuery.data?.pagination;
  const selectedBooking =
    detailQuery.data ?? bookings.find((b) => b.id === selectedId) ?? null;

  const kpis = useMemo<KpiStripItem[]>(
    () => [
      {
        label: 'Queue Total',
        value: bookingsQuery.isError ? '—' : (pagination?.total ?? (bookingsQuery.isLoading ? '…' : bookings.length)),
        tone: 'neutral',
      },
      {
        label: 'Pending Review',
        value: overviewQuery.isError
          ? '—'
          : overview
            ? overview.pendingBookings ?? 0
            : '…',
        tone: overviewQuery.isError
          ? 'neutral'
          : (overview?.pendingBookings ?? 0) > 0
            ? 'warning'
            : 'success',
      },
    ],
    [
      bookingsQuery.isError,
      bookingsQuery.isLoading,
      pagination?.total,
      bookings.length,
      overviewQuery.isError,
      overview,
    ],
  );

  const columns = useMemo<ResponsiveColumn<BookingRequest>[]>(
    () => [
      {
        key: 'ref',
        header: 'Booking',
        renderCell: (booking) => (
          <div className="min-w-0">
            <span className="font-mono text-xs font-bold text-primary">
              {booking.bookingReference || booking.id.slice(-8)}
            </span>
            <Typography variant="caption" color="textSecondary" className="truncate block">
              {booking.bookingType || 'Booking'}
            </Typography>
          </div>
        ),
      },
      {
        key: 'venue',
        header: 'Business / Service',
        renderCell: (booking) => (
          <div className="min-w-0">
            <Typography variant="body" weight="semibold" color="textPrimary" className="truncate">
              {booking.business?.businessName ||
                booking.business?.name ||
                booking.businessName ||
                `Business ${booking.businessId.slice(0, 8)}`}
            </Typography>
            <Typography variant="caption" color="textSecondary" className="truncate block">
              {booking.service?.serviceName || booking.serviceName || 'Reservation'}
            </Typography>
          </div>
        ),
      },
      {
        key: 'schedule',
        header: 'Schedule',
        hideBelowLg: true,
        renderCell: (booking) => (
          <span className="whitespace-nowrap text-xs">
            {formatShortDate(getBookingDate(booking))}
          </span>
        ),
      },
      {
        key: 'value',
        header: 'Value',
        align: 'right',
        renderCell: (booking) => (
          <span className="whitespace-nowrap text-xs font-bold tabular-nums">
            {formatPrice(booking)}
          </span>
        ),
      },
      {
        key: 'status',
        header: 'Status',
        renderCell: (booking) => {
          const st = normalizeStatus(booking.status);
          return (
            <Badge
              variant={st === 'ACCEPTED' ? 'success' : st === 'DECLINED' ? 'danger' : 'warning'}
              size="sm"
            >
              {statusLabel(booking.status)}
            </Badge>
          );
        },
      },
    ],
    [],
  );

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Operations"
        title="Booking Queue"
        subtitle="Review reservation inquiries, partner responses, and payment modes."
        actions={
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              void bookingsQuery.refetch();
              void overviewQuery.refetch();
            }}
            leftIcon={<AppIcon name="refresh-cw" size={14} />}
          >
            Refresh
          </Button>
        }
      />

      <KpiStrip items={kpis} columnsClass="grid-cols-2 sm:grid-cols-2" ariaLabel="Booking queue stats" />

      <FilterBar
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Search ref, business, service..."
        activeFilterCount={(filter !== 'ALL' ? 1 : 0) + (search ? 1 : 0)}
        onResetFilters={() => {
          setFilter('ALL');
          setSearch('');
          setPage(1);
        }}
        sheetTitle="Filter Bookings"
      >
        <ChipFilterStrip<BookingFilter>
          ariaLabel="Booking status filter"
          options={[
            { key: 'ALL', label: 'All' },
            { key: 'REQUESTED', label: 'Pending' },
            { key: 'ACCEPTED', label: 'Confirmed' },
            { key: 'DECLINED', label: 'Declined' },
          ]}
          activeKey={filter}
          onChange={(next) => {
            setFilter(next);
            setPage(1);
          }}
        />
      </FilterBar>

      <ResponsiveDataView<BookingRequest>
        items={bookings}
        getRowKey={(b) => b.id}
        columns={columns}
        onRowClick={(booking) => setSelectedId(booking.id)}
        isLoading={bookingsQuery.isLoading}
        error={
          bookingsQuery.isError
            ? bookingsQuery.error instanceof Error && bookingsQuery.error.message
              ? bookingsQuery.error.message
              : 'Failed to load booking inquiries. Please retry.'
            : null
        }
        onRetry={() => void bookingsQuery.refetch()}
        tableAriaLabel="Admin booking inquiries"
        emptyState={{
          icon: 'calendar',
          title: 'No Booking Inquiries',
          description: 'No booking requests match the active search or status filter.',
        }}
        pagination={
          pagination
            ? {
                page: pagination.page,
                totalPages: pagination.totalPages,
                totalItems: pagination.total,
                onPageChange: setPage,
              }
            : undefined
        }
        renderMobileRow={(booking) => {
          const st = normalizeStatus(booking.status);
          return {
            title:
              booking.business?.businessName ||
              booking.business?.name ||
              booking.businessName ||
              `#${booking.bookingReference || booking.id.slice(-6)}`,
            subtitle: `#${booking.bookingReference || booking.id.slice(-6)} · ${booking.serviceName || booking.bookingType || 'Booking'}`,
            meta: `${formatShortDate(getBookingDate(booking))} · ${formatPrice(booking)}`,
            status: (
              <Badge
                variant={st === 'ACCEPTED' ? 'success' : st === 'DECLINED' ? 'danger' : 'warning'}
                size="sm"
              >
                {statusLabel(booking.status)}
              </Badge>
            ),
          };
        }}
      />

      {selectedBooking ? (
        <BusinessDetailDrawer
          eyebrow="Booking details"
          title={selectedBooking.bookingReference || selectedBooking.id.slice(-8)}
          subtitle={
            selectedBooking.business?.businessName ||
            selectedBooking.business?.name ||
            selectedBooking.businessName ||
            `Business ${selectedBooking.businessId.slice(0, 8)}`
          }
          onClose={() => setSelectedId(null)}
        >
          {detailQuery.isFetching && !detailQuery.data ? (
            <Skeleton height={160} />
          ) : (
            <div className="space-y-4">
              <section className="rounded-lg border border-default bg-surface-sunken p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <Typography variant="caption" color="textSecondary">
                      Status
                    </Typography>
                    <div className="mt-1">
                      <Badge
                        variant={
                          normalizeStatus(selectedBooking.status) === 'ACCEPTED'
                            ? 'success'
                            : normalizeStatus(selectedBooking.status) === 'DECLINED'
                              ? 'danger'
                              : 'warning'
                        }
                      >
                        {statusLabel(selectedBooking.status)}
                      </Badge>
                    </div>
                  </div>
                  <div className="text-right">
                    <Typography variant="caption" color="textSecondary">
                      Price snapshot
                    </Typography>
                    <p className="text-lg font-bold tabular-nums text-primary">
                      {formatPrice(selectedBooking)}
                    </p>
                  </div>
                </div>
              </section>

              <dl className="grid gap-2.5 sm:grid-cols-2">
                {[
                  ['Booking type', selectedBooking.bookingType || 'Not specified'],
                  [
                    'Service',
                    selectedBooking.service?.serviceName ||
                      selectedBooking.serviceName ||
                      selectedBooking.serviceId ||
                      'Not specified',
                  ],
                  ['Check-in', formatShortDate(getBookingDate(selectedBooking))],
                  [
                    'Check-out',
                    formatShortDate(
                      selectedBooking.checkOutDate ||
                        selectedBooking.requestedDates?.checkOut ||
                        selectedBooking.endAt ||
                        null,
                    ),
                  ],
                  [
                    'Guests',
                    String(
                      selectedBooking.requestedDates?.partySize ||
                        selectedBooking.guestCount ||
                        'Not specified',
                    ),
                  ],
                  [
                    'Payment mode',
                    selectedBooking.paymentMode?.replaceAll('_', ' ') || 'Not specified',
                  ],
                  ['Region', selectedBooking.regionCode || 'Not specified'],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-lg border border-default p-2.5">
                    <dt className="text-xs text-secondary">{label}</dt>
                    <dd className="mt-0.5 break-words text-xs font-semibold text-primary">
                      {value}
                    </dd>
                  </div>
                ))}
              </dl>

              {selectedBooking.notes ||
              selectedBooking.travelerNote ||
              selectedBooking.vendorNote ||
              selectedBooking.rejectionReason ||
              selectedBooking.cancellationReason ? (
                <section className="space-y-2">
                  <Typography variant="caption" weight="bold" color="textSecondary">
                    NOTES
                  </Typography>
                  {[
                    selectedBooking.notes,
                    selectedBooking.travelerNote,
                    selectedBooking.vendorNote,
                    selectedBooking.rejectionReason,
                    selectedBooking.cancellationReason,
                  ]
                    .filter((note): note is string => Boolean(note))
                    .map((note, index) => (
                      <p
                        key={`${index}-${note}`}
                        className="rounded-lg border border-default bg-surface-sunken p-2.5 text-xs text-primary"
                      >
                        {note}
                      </p>
                    ))}
                </section>
              ) : null}
            </div>
          )}
        </BusinessDetailDrawer>
      ) : null}
    </div>
  );
}
