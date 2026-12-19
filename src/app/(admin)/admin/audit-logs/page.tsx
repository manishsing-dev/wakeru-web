'use client';

import React, { useMemo, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { localAdminApi } from '@/api/admin';
import { formatDate } from '@/lib/formatters';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import {
  ChipFilterStrip,
  PageHeader,
  ResponsiveDataView,
  type ResponsiveColumn,
} from '@/design-system/components/CompactShellPrimitives';

interface AuditLogEntry {
  id?: string;
  action?: string;
  createdAt?: string;
  timestamp?: string;
  entityId?: string;
  target?: string;
  resource?: string;
  vendorId?: string;
  actor?: string;
  entityType?: string;
  ip?: string;
  details?: unknown;
}

type AuditFilter = 'ALL' | 'BOOKING_ACCEPT' | 'BUSINESS_VERIFY' | 'MEDIA_APPROVE';

export default function AuditLogsPage() {
  const [filter, setFilter] = useState<AuditFilter>('ALL');
  const [page, setPage] = useState(1);

  const logsQuery = useQuery({
    queryKey: ['admin', 'auditLogs', { filter, page }],
    queryFn: ({ signal }) =>
      localAdminApi.getAuditLogs({
        page,
        limit: 20,
        action: filter === 'ALL' ? undefined : filter,
        signal,
      }),
    placeholderData: keepPreviousData,
  });

  const logs = (logsQuery.data?.data ?? []) as AuditLogEntry[];
  const pagination = logsQuery.data?.pagination;

  const columns = useMemo<ResponsiveColumn<AuditLogEntry>[]>(
    () => [
      {
        key: 'ts',
        header: 'Timestamp',
        renderCell: (log) => {
          const ts = log.createdAt || log.timestamp;
          return (
            <span className="whitespace-nowrap text-xs text-secondary">
              {ts ? formatDate(ts) : '—'}
            </span>
          );
        },
      },
      {
        key: 'action',
        header: 'Action',
        renderCell: (log) => (
          <Badge variant="default" size="sm">
            {log.action || 'EVENT'}
          </Badge>
        ),
      },
      {
        key: 'target',
        header: 'Target Resource',
        renderCell: (log) => (
          <span className="font-mono text-xs font-semibold text-primary">
            {log.entityId || log.target || log.resource || '—'}
          </span>
        ),
      },
      {
        key: 'actor',
        header: 'Actor',
        hideBelowLg: true,
        renderCell: (log) => (
          <span className="text-xs text-secondary">
            {log.actor || log.vendorId || 'System'}
          </span>
        ),
      },
      {
        key: 'details',
        header: 'Details',
        hideBelowLg: true,
        renderCell: (log) => (
          <span className="block max-w-xs truncate text-xs text-secondary">
            {typeof log.details === 'string'
              ? log.details
              : log.details
                ? JSON.stringify(log.details)
                : '—'}
          </span>
        ),
      },
    ],
    [],
  );

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Compliance & Security"
        title="System Audit Logs"
        subtitle="Immutable trace of admin actions, verification reviews, and booking mutations."
        actions={
          <Button
            size="sm"
            variant="outline"
            onClick={() => void logsQuery.refetch()}
            leftIcon={<AppIcon name="refresh-cw" size={14} />}
          >
            Refresh
          </Button>
        }
      />

      <ChipFilterStrip<AuditFilter>
        ariaLabel="Filter audit events"
        options={[
          { key: 'ALL', label: 'All Events' },
          { key: 'BOOKING_ACCEPT', label: 'Booking Accept' },
          { key: 'BUSINESS_VERIFY', label: 'Business Verify' },
          { key: 'MEDIA_APPROVE', label: 'Media Approve' },
        ]}
        activeKey={filter}
        onChange={(next) => {
          setFilter(next);
          setPage(1);
        }}
      />

      <ResponsiveDataView<AuditLogEntry>
        items={logs}
        getRowKey={(log) => log.id || `${log.action}-${log.createdAt || log.timestamp}`}
        columns={columns}
        isLoading={logsQuery.isLoading}
        error={
          logsQuery.isError
            ? logsQuery.error instanceof Error && logsQuery.error.message
              ? logsQuery.error.message
              : 'Failed to load audit logs. Please retry.'
            : null
        }
        onRetry={() => void logsQuery.refetch()}
        tableAriaLabel="System audit trail"
        emptyState={{
          icon: 'file-text',
          title: 'No Audit Records',
          description: 'No audit events match the selected action filter.',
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
        renderMobileRow={(log) => {
          const ts = log.createdAt || log.timestamp;
          return {
            title: log.action || 'EVENT',
            subtitle: `Target: ${log.entityId || log.target || log.resource || '—'}`,
            meta: `${log.actor || log.vendorId || 'System'}${ts ? ` · ${formatDate(ts)}` : ''}`,
            status: (
              <Badge variant="default" size="sm">
                {log.entityType || 'LOG'}
              </Badge>
            ),
          };
        }}
      />
    </div>
  );
}
