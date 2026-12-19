'use client';

import React, { useCallback, useMemo, useState } from 'react';
import Image from 'next/image';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { localAdminApi } from '@/api/admin';
import { showToast } from '@/stores/toast.store';
import type { BusinessMedia } from '@/types/local.types';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import {
  ChipFilterStrip,
  PageHeader,
  ResponsiveDataView,
  type ResponsiveColumn,
} from '@/design-system/components/CompactShellPrimitives';
import { Typography } from '@/design-system/components/Typography';

type MediaStatusFilter = 'PENDING' | 'APPROVED' | 'REJECTED' | 'ALL';

export default function MediaModerationPage() {
  const [statusFilter, setStatusFilter] = useState<MediaStatusFilter>('PENDING');
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);

  const mediaQuery = useQuery({
    queryKey: ['admin', 'mediaQueue', { statusFilter, page }],
    queryFn: ({ signal }) =>
      localAdminApi.getMediaQueue({
        page,
        limit: 20,
        view: 'summary',
        status: statusFilter === 'ALL' ? undefined : statusFilter.toLowerCase(),
        signal,
      }),
    placeholderData: keepPreviousData,
  });

  const mediaItems = mediaQuery.data?.data ?? [];
  const pagination = mediaQuery.data?.pagination;

  const handleReview = useCallback(
    async (id: string, status: 'APPROVED' | 'REJECTED') => {
      setBusyId(id);
      try {
        await localAdminApi.reviewMedia(id, status);
        showToast.success('Moderated', `Media ${status.toLowerCase()}.`);
        void mediaQuery.refetch();
      } catch (err: unknown) {
        showToast.error(
          'Action Failed',
          err instanceof Error ? err.message : 'Unable to review media.',
        );
      } finally {
        setBusyId(null);
      }
    },
    [mediaQuery],
  );

  const columns = useMemo<ResponsiveColumn<BusinessMedia>[]>(
    () => [
      {
        key: 'preview',
        header: 'Preview',
        renderCell: (media) =>
          media.mediaType === 'image' || media.mediaType === 'logo' || media.mediaType === 'cover' ? (
            <Image
              src={media.url}
              alt={media.altText || 'Media'}
              width={56}
              height={56}
              unoptimized
              className="h-12 w-12 rounded-lg object-cover"
            />
          ) : (
            <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-surface-muted text-xs text-secondary">
              {media.mediaType || 'File'}
            </div>
          ),
      },
      {
        key: 'type',
        header: 'Asset',
        renderCell: (media) => (
          <div className="min-w-0">
            <Typography variant="body" weight="semibold" color="textPrimary" className="capitalize">
              {media.mediaType || 'image'}
            </Typography>
            <Typography variant="caption" color="textSecondary" className="font-mono truncate block">
              Biz {media.businessId.slice(-8)}
            </Typography>
          </div>
        ),
      },
      {
        key: 'status',
        header: 'Status',
        renderCell: (media) => {
          const st = String(media.moderationStatus || 'PENDING').toUpperCase();
          return (
            <Badge
              variant={st === 'APPROVED' ? 'success' : st === 'REJECTED' ? 'danger' : 'warning'}
              size="sm"
            >
              {st}
            </Badge>
          );
        },
      },
      {
        key: 'actions',
        header: 'Actions',
        align: 'right',
        renderCell: (media) => {
          const st = String(media.moderationStatus || 'PENDING').toUpperCase();
          return st === 'PENDING' ? (
            <div className="flex flex-wrap justify-end gap-1.5">
              <Button
                size="sm"
                variant="primary"
                disabled={busyId === media.id}
                onClick={() => void handleReview(media.id, 'APPROVED')}
              >
                Approve
              </Button>
              <Button
                size="sm"
                variant="danger"
                disabled={busyId === media.id}
                onClick={() => void handleReview(media.id, 'REJECTED')}
              >
                Reject
              </Button>
            </div>
          ) : (
            <Typography variant="caption" color="textSecondary">
              Reviewed
            </Typography>
          );
        },
      },
    ],
    [busyId, handleReview],
  );

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Content Safety"
        title="Media Moderation"
        subtitle="Inspect uploaded venue photos, logos, and cover banners before publishing."
        actions={
          <Button
            size="sm"
            variant="outline"
            onClick={() => void mediaQuery.refetch()}
            leftIcon={<AppIcon name="refresh-cw" size={14} />}
          >
            Refresh
          </Button>
        }
      />

      <ChipFilterStrip<MediaStatusFilter>
        ariaLabel="Media moderation status filter"
        options={[
          { key: 'PENDING', label: 'Pending' },
          { key: 'APPROVED', label: 'Approved' },
          { key: 'REJECTED', label: 'Rejected' },
          { key: 'ALL', label: 'All' },
        ]}
        activeKey={statusFilter}
        onChange={(next) => {
          setStatusFilter(next);
          setPage(1);
        }}
      />

      <ResponsiveDataView<BusinessMedia>
        items={mediaItems}
        getRowKey={(m) => m.id}
        columns={columns}
        isLoading={mediaQuery.isLoading}
        error={
          mediaQuery.isError
            ? mediaQuery.error instanceof Error && mediaQuery.error.message
              ? mediaQuery.error.message
              : 'Failed to load media moderation queue. Please retry.'
            : null
        }
        onRetry={() => void mediaQuery.refetch()}
        tableAriaLabel="Media moderation queue"
        emptyState={{
          icon: 'image',
          title: 'Media Queue Clear',
          description: 'No media items match the selected filter.',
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
        renderMobileRow={(media) => {
          const st = String(media.moderationStatus || 'PENDING').toUpperCase();
          return {
            title: `${String(media.mediaType || 'image').toUpperCase()} · Biz #${media.businessId.slice(-6)}`,
            subtitle: media.altText || media.url,
            status: (
              <Badge
                variant={st === 'APPROVED' ? 'success' : st === 'REJECTED' ? 'danger' : 'warning'}
                size="sm"
              >
                {st}
              </Badge>
            ),
            actions:
              st === 'PENDING' ? (
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={busyId === media.id}
                    onClick={() => void handleReview(media.id, 'APPROVED')}
                  >
                    Approve
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={busyId === media.id}
                    onClick={() => void handleReview(media.id, 'REJECTED')}
                  >
                    Reject
                  </Button>
                </div>
              ) : undefined,
          };
        }}
      />
    </div>
  );
}
