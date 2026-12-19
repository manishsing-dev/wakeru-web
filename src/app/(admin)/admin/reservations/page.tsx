'use client';

import React, { useMemo, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { localAdminApi } from '@/api/admin';
import { BusinessDetailDrawer } from '@/features/vendor/BusinessDetailDrawer';
import { useDebouncedValue } from '@/hooks/useDebounce';
import { formatDate, formatMinorCurrency } from '@/lib/formatters';
import type { Reservation } from '@/types/local.types';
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
import { Typography } from '@/design-system/components/Typography';

type ReservationStatusFilter = 'ALL' | 'CONFIRMED' | 'COMPLETED' | 'CANCELLED';

function getReservationAmountMinor(res: Reservation): number | undefined {
  const record = res as unknown as {
    priceSnapshotMinor?: number | null;
    totalMinor?: number | null;
  };
  return record.priceSnapshotMinor ?? res.priceMinor ?? record.totalMinor ?? undefined;
}

export default function AdminReservationsPage() {
  const [statusFilter, setStatusFilter] = useState<ReservationStatusFilter>('ALL');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search.trim(), 250);
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const reservationsQuery = useQuery({
    queryKey: ['admin', 'reservations', { page, statusFilter, debouncedSearch }],
    queryFn: ({ signal }) =>
      localAdminApi.getReservations({
        page,
        limit: 20,
        view: 'summary',
        status: statusFilter === 'ALL' ? undefined : statusFilter.toLowerCase(),
        search: debouncedSearch || undefined,
        signal,
      }),
    placeholderData: keepPreviousData,
  });

  const detailQuery = useQuery({
    queryKey: ['admin', 'reservationDetail', selectedId || ''],
    queryFn: async ({ signal }) => {
      if (!selectedId) return null;
      const res = await localAdminApi.getReservationById(selectedId, signal);
      return res.data ?? null;
    },
    enabled: Boolean(selectedId),
  });

  const reservations = useMemo(
    () => reservationsQuery.data?.data ?? [],
    [reservationsQuery.data?.data],
  );
  const pagination = reservationsQuery.data?.pagination;
  const selectedReservation =
    detailQuery.data ?? reservations.find((r) => r.id === selectedId) ?? null;

  const columns = useMemo<ResponsiveColumn<Reservation>[]>(
    () => [
      {
        key: 'id',
        header: 'Voucher',
        renderCell: (reservation) => (
          <span className="font-mono text-xs font-bold text-primary">
            {reservation.id.slice(-10)}
          </span>
        ),
      },
      {
        key: 'venue',
        header: 'Venue & Service',
        renderCell: (reservation) => (
          <div className="min-w-0">
            <Typography variant="body" weight="semibold" color="textPrimary" className="truncate">
              {reservation.businessName || reservation.businessId || 'Local Venue'}
            </Typography>
            {reservation.serviceName ? (
              <Typography variant="caption" color="textSecondary" className="truncate block">
                {reservation.serviceName}
              </Typography>
            ) : null}
          </div>
        ),
      },
      {
        key: 'value',
        header: 'Booking Value',
        align: 'right',
        renderCell: (reservation) => {
          const minor = getReservationAmountMinor(reservation);
          return (
            <span className="font-semibold tabular-nums text-xs">
              {typeof minor === 'number'
                ? formatMinorCurrency(minor, reservation.currency || 'INR')
                : '—'}
            </span>
          );
        },
      },
      {
        key: 'validity',
        header: 'Validity Date',
        hideBelowLg: true,
        renderCell: (reservation) => (
          <span className="text-xs text-secondary">
            {reservation.bookingDate
              ? formatDate(reservation.bookingDate)
              : reservation.vendorConfirmedAt
                ? formatDate(reservation.vendorConfirmedAt)
                : 'Confirmed'}
          </span>
        ),
      },
      {
        key: 'status',
        header: 'Status',
        renderCell: (reservation) => {
          const upper = String(reservation.status || '').toUpperCase();
          return (
            <Badge
              variant={
                upper === 'COMPLETED'
                  ? 'neutral'
                  : upper === 'CANCELLED'
                    ? 'danger'
                    : 'success'
              }
              size="sm"
            >
              {upper || 'CONFIRMED'}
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
        eyebrow="Active Vouchers"
        title="Reservations & Keys"
        subtitle="Monitor confirmed guest bookings, digital vouchers, and check-in status."
        actions={
          <Button
            size="sm"
            variant="outline"
            onClick={() => void reservationsQuery.refetch()}
            leftIcon={<AppIcon name="refresh-cw" size={14} />}
          >
            Refresh
          </Button>
        }
      />

      <FilterBar
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Search venue, voucher, or service..."
        activeFilterCount={(statusFilter !== 'ALL' ? 1 : 0) + (search ? 1 : 0)}
        onResetFilters={() => {
          setStatusFilter('ALL');
          setSearch('');
          setPage(1);
        }}
        sheetTitle="Filter Reservations"
      >
        <ChipFilterStrip<ReservationStatusFilter>
          ariaLabel="Reservation status filter"
          options={[
            { key: 'ALL', label: 'All' },
            { key: 'CONFIRMED', label: 'Confirmed' },
            { key: 'COMPLETED', label: 'Completed' },
            { key: 'CANCELLED', label: 'Cancelled' },
          ]}
          activeKey={statusFilter}
          onChange={(next) => {
            setStatusFilter(next);
            setPage(1);
          }}
        />
      </FilterBar>

      <ResponsiveDataView<Reservation>
        items={reservations}
        getRowKey={(r) => r.id}
        columns={columns}
        onRowClick={(r) => setSelectedId(r.id)}
        isLoading={reservationsQuery.isLoading}
        error={
          reservationsQuery.isError
            ? reservationsQuery.error instanceof Error && reservationsQuery.error.message
              ? reservationsQuery.error.message
              : 'Failed to load reservations. Please retry.'
            : null
        }
        onRetry={() => void reservationsQuery.refetch()}
        tableAriaLabel="Confirmed platform reservations"
        emptyState={{
          icon: 'check-circle',
          title: 'No Confirmed Reservations',
          description: 'No confirmed reservations match this filter right now.',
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
        renderMobileRow={(reservation) => {
          const minor = getReservationAmountMinor(reservation);
          const upper = String(reservation.status || '').toUpperCase();
          return {
            title: reservation.businessName || reservation.businessId || 'Local Venue',
            subtitle: `#${reservation.id.slice(-8)}${reservation.serviceName ? ` · ${reservation.serviceName}` : ''}`,
            meta:
              typeof minor === 'number'
                ? formatMinorCurrency(minor, reservation.currency || 'INR')
                : 'Confirmed',
            status: (
              <Badge
                variant={
                  upper === 'COMPLETED'
                    ? 'neutral'
                    : upper === 'CANCELLED'
                      ? 'danger'
                      : 'success'
                }
                size="sm"
              >
                {upper || 'CONFIRMED'}
              </Badge>
            ),
          };
        }}
      />

      {selectedReservation ? (
        <BusinessDetailDrawer
          eyebrow="Reservation detail"
          title={selectedReservation.businessName || selectedReservation.id.slice(-8)}
          subtitle={`Voucher #${selectedReservation.id}`}
          onClose={() => setSelectedId(null)}
        >
          {detailQuery.isFetching && !detailQuery.data ? (
            <Skeleton height={140} />
          ) : (
            <dl className="grid gap-2.5 sm:grid-cols-2">
              {[
                ['Status', String(selectedReservation.status || 'CONFIRMED').toUpperCase()],
                [
                  'Value',
                  typeof getReservationAmountMinor(selectedReservation) === 'number'
                    ? formatMinorCurrency(
                        getReservationAmountMinor(selectedReservation) ?? 0,
                        selectedReservation.currency || 'INR',
                      )
                    : '—',
                ],
                ['Service', selectedReservation.serviceName || 'Standard booking'],
                [
                  'Date',
                  selectedReservation.bookingDate
                    ? formatDate(selectedReservation.bookingDate)
                    : selectedReservation.vendorConfirmedAt
                      ? formatDate(selectedReservation.vendorConfirmedAt)
                      : 'Confirmed',
                ],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg border border-default p-2.5">
                  <dt className="text-xs text-secondary">{label}</dt>
                  <dd className="mt-0.5 text-xs font-semibold text-primary">{value}</dd>
                </div>
              ))}
            </dl>
          )}
        </BusinessDetailDrawer>
      ) : null}
    </div>
  );
}
