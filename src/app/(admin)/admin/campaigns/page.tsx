'use client';

import React, { useCallback, useMemo, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { localAdminApi } from '@/api/admin';
import { useDebouncedValue } from '@/hooks/useDebounce';
import { formatMinorCurrency } from '@/lib/formatters';
import { showToast } from '@/stores/toast.store';
import type { Campaign } from '@/types/local.types';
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
import { Typography } from '@/design-system/components/Typography';

type CampaignFilter = 'ALL' | 'PENDING' | 'ACTIVE' | 'REJECTED';

function getCampaignStatusBadge(campaign: Campaign) {
  const st = String(campaign.moderationStatus || campaign.status || 'PENDING').toUpperCase();
  if (st === 'APPROVED' || st === 'ACTIVE') return { label: st, variant: 'success' as const };
  if (st === 'REJECTED') return { label: st, variant: 'danger' as const };
  return { label: st, variant: 'warning' as const };
}

export default function AdminCampaignsPage() {
  const [statusFilter, setStatusFilter] = useState<CampaignFilter>('ALL');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search.trim(), 250);
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);

  const campaignsQuery = useQuery({
    queryKey: ['admin', 'campaigns', { statusFilter, page, debouncedSearch }],
    queryFn: ({ signal }) =>
      localAdminApi.getCampaigns({
        page,
        limit: 20,
        view: 'summary',
        status: statusFilter === 'ALL' ? undefined : statusFilter.toLowerCase(),
        search: debouncedSearch || undefined,
        signal,
      }),
    placeholderData: keepPreviousData,
  });

  const campaigns = campaignsQuery.data?.data ?? [];
  const pagination = campaignsQuery.data?.pagination;

  const handleReview = useCallback(
    async (id: string, status: 'APPROVED' | 'REJECTED') => {
      setBusyId(id);
      try {
        await localAdminApi.reviewCampaign(id, status);
        showToast.success('Updated', `Campaign ${status.toLowerCase()}.`);
        void campaignsQuery.refetch();
      } catch (err: unknown) {
        showToast.error(
          'Action Failed',
          err instanceof Error ? err.message : 'Unable to review campaign.',
        );
      } finally {
        setBusyId(null);
      }
    },
    [campaignsQuery],
  );

  const columns = useMemo<ResponsiveColumn<Campaign>[]>(
    () => [
      {
        key: 'name',
        header: 'Campaign',
        renderCell: (campaign) => (
          <div className="min-w-0">
            <Typography variant="body" weight="semibold" color="textPrimary">
              {campaign.name || campaign.title || 'Sponsored Campaign'}
            </Typography>
            <Typography variant="caption" color="textSecondary" className="truncate block">
              {campaign.businessId ? `Venue ${campaign.businessId.slice(-8)}` : campaign.id.slice(-8)}
            </Typography>
          </div>
        ),
      },
      {
        key: 'budget',
        header: 'Daily Budget',
        align: 'right',
        renderCell: (campaign) => (
          <span className="font-semibold tabular-nums text-xs">
            {typeof campaign.dailyBudgetMinor === 'number'
              ? `${formatMinorCurrency(campaign.dailyBudgetMinor, campaign.currency || 'INR')} / day`
              : '—'}
          </span>
        ),
      },
      {
        key: 'status',
        header: 'Status',
        renderCell: (campaign) => {
          const b = getCampaignStatusBadge(campaign);
          return (
            <Badge variant={b.variant} size="sm">
              {b.label}
            </Badge>
          );
        },
      },
      {
        key: 'actions',
        header: 'Actions',
        align: 'right',
        renderCell: (campaign) => (
          <div className="flex flex-wrap justify-end gap-1.5">
            <Button
              variant="primary"
              size="sm"
              disabled={busyId === campaign.id}
              onClick={() => void handleReview(campaign.id, 'APPROVED')}
            >
              Approve
            </Button>
            <Button
              variant="danger"
              size="sm"
              disabled={busyId === campaign.id}
              onClick={() => void handleReview(campaign.id, 'REJECTED')}
            >
              Reject
            </Button>
          </div>
        ),
      },
    ],
    [busyId, handleReview],
  );

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Promotional Placements"
        title="Ad Campaigns"
        subtitle="Review and approve sponsored vendor visibility across Discover search feeds."
        actions={
          <Button
            size="sm"
            variant="outline"
            onClick={() => void campaignsQuery.refetch()}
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
        searchPlaceholder="Search campaign name or ID..."
        activeFilterCount={(statusFilter !== 'ALL' ? 1 : 0) + (search ? 1 : 0)}
        onResetFilters={() => {
          setStatusFilter('ALL');
          setSearch('');
          setPage(1);
        }}
        sheetTitle="Filter Ad Campaigns"
      >
        <ChipFilterStrip<CampaignFilter>
          ariaLabel="Campaign moderation filter"
          options={[
            { key: 'ALL', label: 'All' },
            { key: 'PENDING', label: 'Pending' },
            { key: 'ACTIVE', label: 'Active' },
            { key: 'REJECTED', label: 'Rejected' },
          ]}
          activeKey={statusFilter}
          onChange={(next) => {
            setStatusFilter(next);
            setPage(1);
          }}
        />
      </FilterBar>

      <ResponsiveDataView<Campaign>
        items={campaigns}
        getRowKey={(c) => c.id}
        columns={columns}
        isLoading={campaignsQuery.isLoading}
        error={
          campaignsQuery.isError
            ? campaignsQuery.error instanceof Error && campaignsQuery.error.message
              ? campaignsQuery.error.message
              : 'Failed to load ad campaigns. Please retry.'
            : null
        }
        onRetry={() => void campaignsQuery.refetch()}
        tableAriaLabel="Ad campaigns queue"
        emptyState={{
          icon: 'megaphone',
          title: 'No Ad Campaigns',
          description: 'No campaigns match the active search or status filter.',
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
        renderMobileRow={(campaign) => {
          const b = getCampaignStatusBadge(campaign);
          return {
            title: campaign.name || campaign.title || 'Sponsored Campaign',
            subtitle: campaign.businessId ? `Venue ${campaign.businessId.slice(-8)}` : campaign.id,
            meta:
              typeof campaign.dailyBudgetMinor === 'number'
                ? `${formatMinorCurrency(campaign.dailyBudgetMinor, campaign.currency || 'INR')} / day`
                : undefined,
            status: (
              <Badge variant={b.variant} size="sm">
                {b.label}
              </Badge>
            ),
            actions: (
              <div className="flex flex-wrap gap-1.5">
                <Button
                  size="sm"
                  variant="primary"
                  disabled={busyId === campaign.id}
                  onClick={() => void handleReview(campaign.id, 'APPROVED')}
                >
                  Approve
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  disabled={busyId === campaign.id}
                  onClick={() => void handleReview(campaign.id, 'REJECTED')}
                >
                  Reject
                </Button>
              </div>
            ),
          };
        }}
      />
    </div>
  );
}
