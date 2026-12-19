'use client';

import React, { useCallback, useMemo, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { localAdminApi } from '@/api/admin';
import { formatDate } from '@/lib/formatters';
import { showConfirmDialog } from '@/stores/dialog.store';
import { showToast } from '@/stores/toast.store';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import {
  ChipFilterStrip,
  PageHeader,
  ResponsiveDataView,
  type ResponsiveColumn,
} from '@/design-system/components/CompactShellPrimitives';
import { Skeleton } from '@/design-system/components/Feedback';
import { Modal } from '@/design-system/components/Modal';
import { Typography } from '@/design-system/components/Typography';

interface ReviewReportRow {
  id: string;
  reviewId: string;
  reason?: string;
  status?: string;
  createdAt?: string;
  reportedBy?: string;
  businessName?: string;
  review?: { comment?: string; rating?: number } | null;
}

type ReportStatusFilter = 'pending' | 'dismissed' | 'ALL';

export default function ReviewReportsPage() {
  const [statusFilter, setStatusFilter] = useState<ReportStatusFilter>('pending');
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [inspectReviewId, setInspectReviewId] = useState<string | null>(null);

  const reviewDetailQuery = useQuery({
    queryKey: ['admin', 'reviewDetail', inspectReviewId],
    queryFn: async () => {
      if (!inspectReviewId) return null;
      const res = await localAdminApi.getReviewDetail(inspectReviewId);
      return res?.data ?? null;
    },
    enabled: Boolean(inspectReviewId),
  });

  const reportsQuery = useQuery({
    queryKey: ['admin', 'reviewReports', { statusFilter, page }],
    queryFn: async ({ signal }) =>
      localAdminApi.getReviewReports({ status: statusFilter, page, limit: 20, signal }),
    placeholderData: keepPreviousData,
  });

  const reports = (reportsQuery.data?.data ?? []) as unknown as ReviewReportRow[];
  const pagination = reportsQuery.data?.pagination;

  const handleDismiss = useCallback(
    async (reportId: string) => {
      setBusyId(reportId);
      try {
        await localAdminApi.dismissReviewReport(reportId);
        showToast.info('Dismissed', 'Review flag marked as dismissed.');
        void reportsQuery.refetch();
      } catch (err: unknown) {
        showToast.error(
          'Action Failed',
          err instanceof Error ? err.message : 'Unable to dismiss report.',
        );
      } finally {
        setBusyId(null);
      }
    },
    [reportsQuery],
  );

  const handleDelete = useCallback(
    (reviewId: string, reportId: string) => {
      showConfirmDialog({
        title: 'Remove Reported Review?',
        message: 'This permanently hides/removes the flagged review from public listings.',
        confirmLabel: 'Remove Review',
        destructive: true,
        onConfirm: async () => {
          setBusyId(reportId);
          try {
            await localAdminApi.deleteReview(reviewId);
            showToast.success('Removed', 'Reported review removed.');
            void reportsQuery.refetch();
          } catch (err: unknown) {
            showToast.error(
              'Action Failed',
              err instanceof Error ? err.message : 'Unable to delete review.',
            );
          } finally {
            setBusyId(null);
          }
        },
      });
    },
    [reportsQuery],
  );

  const columns = useMemo<ResponsiveColumn<ReviewReportRow>[]>(
    () => [
      {
        key: 'date',
        header: 'Reported',
        renderCell: (report) => (
          <span className="whitespace-nowrap text-xs text-secondary">
            {report.createdAt ? formatDate(report.createdAt) : '—'}
          </span>
        ),
      },
      {
        key: 'reason',
        header: 'Dispute Reason',
        renderCell: (report) => (
          <div className="min-w-0">
            <Typography variant="body" weight="semibold" color="textPrimary">
              {report.reason || 'Policy violation'}
            </Typography>
            <Typography variant="caption" color="textSecondary" className="truncate block">
              Review: {report.reviewId.slice(-8)}
              {report.review?.comment ? ` · "${report.review.comment}"` : ''}
            </Typography>
          </div>
        ),
      },
      {
        key: 'reporter',
        header: 'Reporter',
        hideBelowLg: true,
        renderCell: (report) => (
          <span className="text-xs text-secondary">{report.reportedBy || 'Host Partner'}</span>
        ),
      },
      {
        key: 'status',
        header: 'Status',
        renderCell: (report) => {
          const upper = String(report.status || 'PENDING').toUpperCase();
          return (
            <Badge variant={upper === 'DISMISSED' ? 'neutral' : 'warning'} size="sm">
              {upper}
            </Badge>
          );
        },
      },
      {
        key: 'actions',
        header: 'Actions',
        align: 'right',
        renderCell: (report) => (
          <div className="flex flex-wrap justify-end gap-1.5">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setInspectReviewId(report.reviewId)}
            >
              Inspect
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={busyId === report.id}
              onClick={() => void handleDismiss(report.id)}
            >
              Dismiss
            </Button>
            <Button
              variant="danger"
              size="sm"
              disabled={busyId === report.id}
              onClick={() => handleDelete(report.reviewId, report.id)}
            >
              Remove Review
            </Button>
          </div>
        ),
      },
    ],
    [busyId, handleDismiss, handleDelete],
  );

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Community Trust"
        title="Reported Reviews"
        subtitle="Review community flags, competitor disputes, and inappropriate traveler feedback."
        actions={
          <Button
            size="sm"
            variant="outline"
            onClick={() => void reportsQuery.refetch()}
            leftIcon={<AppIcon name="refresh-cw" size={14} />}
          >
            Refresh
          </Button>
        }
      />

      <ChipFilterStrip<ReportStatusFilter>
        ariaLabel="Review report status filter"
        options={[
          { key: 'pending', label: 'Pending' },
          { key: 'dismissed', label: 'Dismissed' },
          { key: 'ALL', label: 'All' },
        ]}
        activeKey={statusFilter}
        onChange={(next) => {
          setStatusFilter(next);
          setPage(1);
        }}
      />

      <ResponsiveDataView<ReviewReportRow>
        items={reports}
        getRowKey={(r) => r.id}
        columns={columns}
        isLoading={reportsQuery.isLoading}
        error={
          reportsQuery.isError
            ? reportsQuery.error instanceof Error && reportsQuery.error.message
              ? reportsQuery.error.message
              : 'Failed to load review reports. Please retry.'
            : null
        }
        onRetry={() => void reportsQuery.refetch()}
        tableAriaLabel="Reported reviews moderation queue"
        emptyState={{
          icon: 'flag',
          title: 'No Review Disputes',
          description: 'No review reports match the selected status filter.',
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
        renderMobileRow={(report) => {
          const upper = String(report.status || 'PENDING').toUpperCase();
          return {
            title: report.reason || 'Policy violation',
            subtitle: `Review #${report.reviewId.slice(-8)} · ${report.reportedBy || 'Host Partner'}`,
            meta: report.createdAt ? formatDate(report.createdAt) : undefined,
            status: (
              <Badge variant={upper === 'DISMISSED' ? 'neutral' : 'warning'} size="sm">
                {upper}
              </Badge>
            ),
            actions: (
              <div className="flex flex-wrap gap-1.5">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busyId === report.id}
                  onClick={() => void handleDismiss(report.id)}
                >
                  Dismiss
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  disabled={busyId === report.id}
                  onClick={() => handleDelete(report.reviewId, report.id)}
                >
                  Remove
                </Button>
              </div>
            ),
          };
        }}
      />

      <Modal
        isOpen={Boolean(inspectReviewId)}
        onClose={() => setInspectReviewId(null)}
        title={reviewDetailQuery.data?.business?.businessName || 'Reported Review Detail'}
        size="md"
      >
        {reviewDetailQuery.isLoading ? (
          <Skeleton height={120} />
        ) : reviewDetailQuery.data ? (
          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <Typography variant="body" weight="bold" color="textPrimary">
                Rating: {reviewDetailQuery.data.rating ?? '—'} ★
              </Typography>
              <Badge variant="neutral" size="sm">
                {String(reviewDetailQuery.data.status || 'PUBLISHED').toUpperCase()}
              </Badge>
            </div>
            {reviewDetailQuery.data.title ? (
              <Typography variant="bodySm" weight="semibold" color="textPrimary">
                {reviewDetailQuery.data.title}
              </Typography>
            ) : null}
            <Typography variant="bodySm" color="textSecondary">
              {reviewDetailQuery.data.comment || 'No review comment provided.'}
            </Typography>
            {Array.isArray(reviewDetailQuery.data.reports) && reviewDetailQuery.data.reports.length > 0 ? (
              <div className="space-y-1.5 border-t border-default pt-2">
                <Typography variant="caption" weight="bold" color="textSecondary">
                  Flag History ({reviewDetailQuery.data.reports.length})
                </Typography>
                {reviewDetailQuery.data.reports.map((r) => (
                  <div key={r.id} className="text-xs text-secondary">
                    · {r.reason || 'Policy report'} ({r.status || 'pending'})
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : (
          <Typography variant="bodySm" color="textSecondary">
            Unable to load full review details.
          </Typography>
        )}
      </Modal>
    </div>
  );
}
