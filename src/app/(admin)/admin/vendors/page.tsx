'use client';

import React, { useCallback, useMemo, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { localAdminApi } from '@/api/admin';
import { queryKeys } from '@/hooks/queryKeys';
import { useDebouncedValue } from '@/hooks/useDebounce';
import { useAdminOverview, useReinstateVendor, useSuspendVendor } from '@/hooks/useLocal';
import {
  useAdminUpdatePlatformFlags,
  usePlatformFlags,
} from '@/hooks/usePlatformFlags';
import { showToast } from '@/stores/toast.store';
import type { VendorProfile } from '@/types/local.types';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Modal } from '@/design-system/components/Modal';
import {
  ChipFilterStrip,
  FilterBar,
  PageHeader,
  ResponsiveDataView,
  type ResponsiveColumn,
} from '@/design-system/components/CompactShellPrimitives';
import { KpiStrip, type KpiStripItem } from '@/design-system/components/StatCard';
import { Typography } from '@/design-system/components/Typography';

type VendorStatusFilter = 'ALL' | 'ACTIVE' | 'SUSPENDED';

export default function VendorsPage() {
  const [statusFilter, setStatusFilter] = useState<VendorStatusFilter>('ALL');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search.trim(), 250);
  const [page, setPage] = useState(1);
  const [standingTarget, setStandingTarget] = useState<{
    vendor: VendorProfile;
    mode: 'suspend' | 'reinstate';
  } | null>(null);
  const [standingReason, setStandingReason] = useState('');

  const overviewQuery = useAdminOverview();
  const overview = overviewQuery.data?.data;
  const {
    vendorRegistrationEnabled,
    vendorContactVerificationChannel,
    isLoading: flagsLoading,
  } = usePlatformFlags();
  const updateFlags = useAdminUpdatePlatformFlags();

  const vendorsQuery = useQuery({
    queryKey: queryKeys.local.adminVendors(page, {
      limit: 20,
      status: statusFilter === 'ALL' ? undefined : statusFilter.toLowerCase(),
      search: debouncedSearch || undefined,
    }),
    queryFn: ({ signal }) =>
      localAdminApi.getVendors({
        page,
        limit: 20,
        status: statusFilter === 'ALL' ? undefined : statusFilter.toLowerCase(),
        search: debouncedSearch || undefined,
        signal,
      }),
    placeholderData: keepPreviousData,
  });

  const suspendVendor = useSuspendVendor();
  const reinstateVendor = useReinstateVendor();
  const standingPending = suspendVendor.isPending || reinstateVendor.isPending;
  const vendors = vendorsQuery.data?.data ?? [];
  const pagination = vendorsQuery.data?.pagination;

  const openStandingModal = useCallback((vendor: VendorProfile) => {
    const isSuspended = String(vendor.status || '').toUpperCase() === 'SUSPENDED';
    setStandingTarget({ vendor, mode: isSuspended ? 'reinstate' : 'suspend' });
    setStandingReason('');
  }, []);

  const handleConfirmStanding = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      if (!standingTarget) return;
      const { vendor, mode } = standingTarget;
      const trimmedReason = standingReason.trim() || undefined;
      if (mode === 'suspend') {
        suspendVendor.mutate(
          { id: vendor.id, reason: trimmedReason },
          {
            onSuccess: (res) => {
              const hiddenCount = res?.data?.cascadedBusinessesCount ?? 0;
              const openRes = res?.data?.activeReservationsCount ?? 0;
              showToast.success(
                'Partner Suspended',
                `Account suspended; ${hiddenCount} listing(s) hidden.${openRes > 0 ? ` (${openRes} active reservation(s) preserved.)` : ''}`,
              );
              setStandingTarget(null);
              void vendorsQuery.refetch();
              void overviewQuery.refetch();
            },
            onError: (err) => showToast.fromError(err, 'Suspend Failed'),
          },
        );
      } else {
        reinstateVendor.mutate(
          { id: vendor.id, reason: trimmedReason },
          {
            onSuccess: (res) => {
              const restoredCount = res?.data?.restoredBusinessesCount ?? 0;
              showToast.success(
                'Partner Reinstated',
                `Account reinstated; ${restoredCount} verified listing(s) restored.`,
              );
              setStandingTarget(null);
              void vendorsQuery.refetch();
              void overviewQuery.refetch();
            },
            onError: (err) => showToast.fromError(err, 'Reinstate Failed'),
          },
        );
      }
    },
    [standingTarget, standingReason, suspendVendor, reinstateVendor, vendorsQuery, overviewQuery],
  );

  const kpis = useMemo<KpiStripItem[]>(
    () => [
      {
        label: 'Vendor Partners',
        value: overviewQuery.isError && vendorsQuery.isError
          ? '—'
          : (overview?.totalVendors ?? (vendorsQuery.isError ? '—' : (pagination?.total ?? (vendorsQuery.isLoading ? '…' : vendors.length)))),
        tone: 'accent',
      },
      {
        label: 'Active Listings',
        value: overviewQuery.isError ? '—' : overview ? overview.activeBusinesses ?? 0 : '…',
        tone: overviewQuery.isError ? 'neutral' : 'success',
      },
      {
        label: 'Pending KYC',
        value: overviewQuery.isError ? '—' : overview ? overview.pendingBusinesses ?? 0 : '…',
        tone: overviewQuery.isError
          ? 'neutral'
          : (overview?.pendingBusinesses ?? 0) > 0
            ? 'warning'
            : 'neutral',
      },
    ],
    [
      overviewQuery.isError,
      vendorsQuery.isError,
      vendorsQuery.isLoading,
      overview,
      pagination?.total,
      vendors.length,
    ],
  );

  const columns = useMemo<ResponsiveColumn<VendorProfile>[]>(
    () => [
      {
        key: 'email',
        header: 'Partner Account',
        renderCell: (vendor) => (
          <div className="min-w-0">
            <Typography variant="body" weight="semibold" color="textPrimary">
              {vendor.email || 'Unassigned email'}
            </Typography>
            <Typography variant="caption" color="textSecondary" className="truncate">
              {vendor.id}
            </Typography>
          </div>
        ),
      },
      {
        key: 'status',
        header: 'Status',
        renderCell: (vendor) => {
          const suspended = String(vendor.status || '').toUpperCase() === 'SUSPENDED';
          return (
            <Badge variant={suspended ? 'danger' : 'success'} size="sm">
              {(vendor.status || 'ACTIVE').toUpperCase()}
            </Badge>
          );
        },
      },
      {
        key: 'actions',
        header: 'Action',
        align: 'right',
        renderCell: (vendor) => {
          const suspended = String(vendor.status || '').toUpperCase() === 'SUSPENDED';
          return (
            <Button
              size="sm"
              variant={suspended ? 'outline' : 'danger'}
              disabled={standingPending}
              onClick={() => openStandingModal(vendor)}
            >
              {suspended ? 'Reinstate Partner' : 'Suspend Partner'}
            </Button>
          );
        },
      },
    ],
    [standingPending, openStandingModal],
  );

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Partner Network"
        title="Vendor Partners"
        subtitle="Authorized hosts, hotel operators, and experience guides on Wakeru."
        actions={
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              void vendorsQuery.refetch();
              void overviewQuery.refetch();
            }}
            leftIcon={<AppIcon name="refresh-cw" size={14} />}
          >
            Refresh
          </Button>
        }
      />

      <div
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4"
        style={{
          borderColor: 'var(--token-semantic-colors-border-light)',
          backgroundColor: 'var(--token-semantic-colors-surface-raised)',
        }}
      >
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Typography variant="body" weight="semibold" color="textPrimary">
              New Vendor Registration &amp; Self-Onboarding
            </Typography>
            <Badge
              variant={vendorRegistrationEnabled ? 'success' : 'warning'}
              size="sm"
            >
              {vendorRegistrationEnabled ? 'Open' : 'Paused'}
            </Badge>
          </div>
          <Typography variant="caption" color="textSecondary">
            {vendorRegistrationEnabled
              ? 'Travelers can switch to Business mode and register new partner listings across Web & Mobile.'
              : 'New vendor signups and Business mode onboarding are blocked. Existing vendors keep access.'}
          </Typography>
        </div>
        <Button
          size="sm"
          variant={vendorRegistrationEnabled ? 'danger' : 'primary'}
          isLoading={updateFlags.isPending}
          disabled={flagsLoading}
          onClick={() =>
            updateFlags.mutate({
              vendorRegistrationEnabled: !vendorRegistrationEnabled,
            })
          }
          leftIcon={
            <AppIcon
              name={vendorRegistrationEnabled ? 'pause-circle' : 'play-circle'}
              size={14}
            />
          }
        >
          {vendorRegistrationEnabled
            ? 'Pause Vendor Registration'
            : 'Enable Vendor Registration'}
        </Button>
      </div>

      <label className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4">
        <span className="space-y-0.5">
          <Typography variant="body" weight="semibold" color="textPrimary">
            Vendor contact verification
          </Typography>
          <Typography variant="caption" color="textSecondary">
            Choose which code vendors must complete before a listing can be approved.
          </Typography>
        </span>
        <select
          aria-label="Vendor contact verification method"
          className="rounded-lg border bg-surface px-3 py-2 text-sm"
          disabled={flagsLoading || updateFlags.isPending}
          value={vendorContactVerificationChannel}
          onChange={(event) =>
            updateFlags.mutate({
              vendorContactVerificationChannel: event.target.value === 'sms' ? 'sms' : 'email',
            })
          }
        >
          <option value="email">Partner email</option>
          <option value="sms">Phone SMS</option>
        </select>
      </label>

      <KpiStrip items={kpis} columnsClass="grid-cols-1 sm:grid-cols-3" ariaLabel="Vendor stats" />

      <FilterBar
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Search email or vendor ID..."
        activeFilterCount={(statusFilter !== 'ALL' ? 1 : 0) + (search ? 1 : 0)}
        onResetFilters={() => {
          setStatusFilter('ALL');
          setSearch('');
          setPage(1);
        }}
        sheetTitle="Filter Vendor Partners"
      >
        <ChipFilterStrip<VendorStatusFilter>
          ariaLabel="Vendor standing filter"
          options={[
            { key: 'ALL', label: 'All' },
            { key: 'ACTIVE', label: 'Active' },
            { key: 'SUSPENDED', label: 'Suspended' },
          ]}
          activeKey={statusFilter}
          onChange={(next) => {
            setStatusFilter(next);
            setPage(1);
          }}
        />
      </FilterBar>

      <ResponsiveDataView<VendorProfile>
        items={vendors}
        getRowKey={(v) => v.id}
        columns={columns}
        isLoading={vendorsQuery.isLoading}
        error={
          vendorsQuery.isError
            ? vendorsQuery.error instanceof Error && vendorsQuery.error.message
              ? vendorsQuery.error.message
              : 'Failed to load vendor accounts. Please retry.'
            : null
        }
        onRetry={() => void vendorsQuery.refetch()}
        tableAriaLabel="Registered vendor partners"
        emptyState={{
          icon: 'users',
          title: 'No Vendor Partners',
          description: 'No vendor accounts match the selected filter.',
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
        renderMobileRow={(vendor) => {
          const suspended = String(vendor.status || '').toUpperCase() === 'SUSPENDED';
          return {
            title: vendor.email || vendor.id,
            subtitle: `ID: ${vendor.id}`,
            status: (
              <Badge variant={suspended ? 'danger' : 'success'} size="sm">
                {(vendor.status || 'ACTIVE').toUpperCase()}
              </Badge>
            ),
            actions: (
              <Button
                size="sm"
                variant={suspended ? 'outline' : 'danger'}
                disabled={standingPending}
                onClick={() => openStandingModal(vendor)}
              >
                {suspended ? 'Reinstate' : 'Suspend'}
              </Button>
            ),
          };
        }}
      />

      <Modal
        isOpen={Boolean(standingTarget)}
        onClose={() => setStandingTarget(null)}
        title={
          standingTarget?.mode === 'suspend'
            ? 'Suspend Vendor Partner'
            : 'Reinstate Vendor Partner'
        }
      >
        <form onSubmit={handleConfirmStanding} className="space-y-4">
          <Typography variant="body" color="textSecondary">
            {standingTarget?.mode === 'suspend'
              ? `Suspending ${standingTarget.vendor.email || standingTarget.vendor.id} will block partner access and hide their active listings from traveler discovery.`
              : `Reinstating ${standingTarget?.vendor.email || standingTarget?.vendor.id} restores partner access and re-enables previously verified live listings.`}
          </Typography>
          <div className="space-y-1">
            <label htmlFor="vendor-standing-reason" className="block text-xs font-semibold text-secondary">
              Reason (logged in audit history &amp; emailed to partner)
            </label>
            <textarea
              id="vendor-standing-reason"
              rows={3}
              value={standingReason}
              onChange={(e) => setStandingReason(e.target.value)}
              placeholder={
                standingTarget?.mode === 'suspend'
                  ? 'e.g. Policy compliance review or expired mandatory trade license'
                  : 'e.g. Compliance documents verified and accepted'
              }
              className="w-full rounded-xl border border-default bg-surface p-2.5 text-sm text-primary"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setStandingTarget(null)}>
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              variant={standingTarget?.mode === 'suspend' ? 'danger' : 'primary'}
              isLoading={standingPending}
            >
              {standingTarget?.mode === 'suspend' ? 'Confirm Suspend' : 'Confirm Reinstate'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
