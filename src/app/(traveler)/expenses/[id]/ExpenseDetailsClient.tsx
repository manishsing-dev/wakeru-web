'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExpenseAuditHistoryPanel } from '@/components/expense/ExpenseAuditHistoryPanel';
import { expensesApi } from '@/api/expenses';
import { queryKeys } from '@/hooks/queryKeys';
import { useAuth } from '@/features/auth/AuthContext';
import {
  useAddComment,
  useArchiveExpense,
  useDeleteComment,
  useDeleteExpensePermanent,
  useExpense,
  useMarkSplitPaid,
  useUnarchiveExpense,
} from '@/hooks/useExpenses';
import { formatCurrency, formatDate, getCategoryMeta, getInitials } from '@/lib/formatters';
import { getTripCoverImage } from '@/lib/tripImage';
import { getExpenseNoteDisplay } from '@/lib/expenseNoteDisplay';
import { showConfirmDialog } from '@/stores/dialog.store';
import { showToast } from '@/stores/toast.store';
import type { IExpense, ISplit } from '@/types/expense.types';
import { AppIcon, type AppIconName } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { EmptyState, ProgressBar, RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
import { GlassCard } from '@/design-system/components/GlassCard';
import { Input } from '@/design-system/components/Input';
import { Modal } from '@/design-system/components/Modal';
import { Typography } from '@/design-system/components/Typography';

const CATEGORY_ICON_MAP: Record<string, AppIconName> = {
  food: 'utensils',
  stay: 'hotel',
  transport: 'car',
  activity: 'zap',
  shopping: 'shopping-bag',
  health: 'heart-pulse',
  bills: 'file-text',
  other: 'tag',
};

interface ExpenseCommentItem {
  _id?: string;
  id?: string;
  userId?: string;
  authorName?: string;
  user?: { displayName?: string };
  text?: string;
  content?: string;
  createdAt?: string;
}

type ExtendedExpense = Omit<IExpense, 'comments'> & {
  comments?: ExpenseCommentItem[];
  receiptUrl?: string;
  stopTitle?: string;
  tags?: string[];
};

export function ExpenseDetailsClient({ expenseId }: { expenseId: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, isAuthenticated, isInitialized } = useAuth();

  const [commentText, setCommentText] = useState('');
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [correctionModalOpen, setCorrectionModalOpen] = useState(false);
  const [proposedAmountInput, setProposedAmountInput] = useState('');
  const [correctionReason, setCorrectionReason] = useState('');

  const {
    data: rawExpense,
    isLoading,
    isFetching,
    isError,
    refetch,
  } = useExpense(expenseId === 'new' ? '' : expenseId);

  const expense = rawExpense && (rawExpense._id || rawExpense.id) === expenseId ? rawExpense as ExtendedExpense : undefined;
  const isExpenseAuthorized = isAuthenticated && Boolean(expense) && !isError;

  const { mutate: archiveExpense, isPending: isArchiving } = useArchiveExpense();
  const { mutate: unarchiveExpense, isPending: isUnarchiving } = useUnarchiveExpense();
  const { mutate: deletePermanent, isPending: isDeleting } = useDeleteExpensePermanent();
  const { mutate: markPaid, isPending: isMarkingPaid } = useMarkSplitPaid();
  const { mutate: addComment, isPending: isAddingComment } = useAddComment();
  const { mutate: deleteComment } = useDeleteComment();

  const { data: correctionData, refetch: refetchCorrections } = useQuery({
    queryKey: queryKeys.expenses.corrections(expenseId),
    queryFn: async () => {
      const res = await expensesApi.listCorrectionRequests(expenseId);
      return res.data ?? { isLockedBySettlement: false, requests: [], adjustments: [] };
    },
    enabled: isExpenseAuthorized && Boolean(expenseId && expenseId !== 'new'),
    staleTime: 15_000,
  });

  const createCorrectionMutation = useMutation({
    mutationFn: async (payload: { proposedAmountLocal: number; reason: string }) => {
      const res = await expensesApi.createCorrectionRequest(expenseId, payload);
      return res.data;
    },
    onSuccess: () => {
      showToast.success('Correction Requested', 'Affected participants have been notified.');
      setCorrectionModalOpen(false);
      setCorrectionReason('');
      void refetchCorrections();
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
    onError: (err: unknown) => {
      showToast.fromError(err, 'Request Failed');
    },
  });

  const respondCorrectionMutation = useMutation({
    mutationFn: async (params: { requestId: string; decision: 'approve' | 'reject' }) => {
      const res = await expensesApi.respondToCorrectionRequest(
        expenseId,
        params.requestId,
        params.decision,
      );
      return res.data;
    },
    onSuccess: (_data, vars) => {
      showToast.success(
        vars.decision === 'approve' ? 'Adjustment Recorded' : 'Request Declined',
        vars.decision === 'approve'
          ? 'Linked adjustment expense added without altering historical records.'
          : 'Correction request declined.',
      );
      void refetchCorrections();
      void refetch();
      void queryClient.invalidateQueries({ queryKey: ['expenses'] });
      void queryClient.invalidateQueries({ queryKey: ['settlements'] });
      void queryClient.invalidateQueries({ queryKey: ['ledger'] });
      void queryClient.invalidateQueries({ queryKey: ['trips'] });
    },
    onError: (err: unknown) => {
      showToast.fromError(err, 'Action Failed');
    },
  });

  const resolvedTripId = useMemo(() => {
    const rawTripId = expense?.tripId as string | { _id?: string; title?: string } | undefined;
    if (!rawTripId) return '';
    return typeof rawTripId === 'string' ? rawTripId : rawTripId._id || '';
  }, [expense]);

  const resolvedTripTitle = useMemo(() => {
    const rawTripId = expense?.tripId as string | { _id?: string; title?: string } | undefined;
    if (!rawTripId || typeof rawTripId === 'string') return '';
    return rawTripId.title || '';
  }, [expense]);

  if (expenseId === 'new') {
    router.replace('/quick-actions');
    return null;
  }

  const hasCached = Boolean(expense);

  if (!isInitialized || (isLoading && !hasCached)) {
    return (
      <div className="mx-auto max-w-5xl space-y-4">
        <Skeleton height={48} />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <Skeleton height={220} />
            <Skeleton height={260} />
          </div>
          <div className="space-y-4 lg:col-span-5">
            <Skeleton height={220} />
            <Skeleton height={240} />
          </div>
        </div>
      </div>
    );
  }

  if (isError || !isAuthenticated) {
    return (
      <RetryErrorState
        title="Unable to Load Expense"
        message="We couldn't fetch this expense from the trip ledger."
        onRetry={() => void refetch()}
      />
    );
  }

  if (!expense) {
    return (
      <Card variant="outlined" padding="lg">
        <EmptyState
          icon="alert-circle"
          title="Expense Not Found"
          description="The expense you're looking for doesn't exist or has been deleted."
          actionLabel="Back to Expenses"
          onAction={() => router.push('/expenses')}
        />
      </Card>
    );
  }

  const displayNote = isFetching ? null : getExpenseNoteDisplay(expense.notes);
  const localCurrency = expense.localCurrency || expense.currency || 'INR';
  const baseCurrency = expense.baseCurrency || localCurrency;
  const amountLocal = expense.amountLocal ?? expense.amount ?? 0;
  const amountBase = expense.amountBase ?? amountLocal;
  const isForeign = localCurrency !== baseCurrency;
  const isArchived = Boolean(expense.isArchived);
  const isSettled = Boolean(expense.isSettled);
  const splits = expense.splits || [];
  const isSettledProtected = Boolean(
    isSettled ||
      correctionData?.isLockedBySettlement ||
      splits.some((s) => s.userId !== expense.paidBy && Boolean(s.isPaid)),
  );
  const currentUserIds = new Set(
    [user?._id, user?.id, user?.firebaseUid].filter(Boolean).map(String),
  );
  const totalSplits = splits.length;
  const paidSplits = splits.filter((s) => s.isPaid).length;
  const settlementProgress = totalSplits > 0 ? Math.round((paidSplits / totalSplits) * 100) : 0;
  const isPayer =
    Boolean(expense.youArePayer) ||
    currentUserIds.has(String(expense.paidBy || ''));
  const attachmentsRaw = (
    expense as { attachments?: Array<string | { url?: string }> }
  ).attachments;
  const primaryReceiptUrl =
    expense.receiptUrl ||
    (Array.isArray(expense.receiptImages) ? expense.receiptImages.find(Boolean) : undefined) ||
    (Array.isArray(attachmentsRaw)
      ? attachmentsRaw
          .map((item) => (typeof item === 'string' ? item : item?.url))
          .find((url): url is string => Boolean(url))
      : undefined);
  const comments = expense.comments || [];
  const categoryKey = (expense.category || 'other').toLowerCase();
  const categoryMeta = getCategoryMeta(categoryKey);
  const categoryIcon: AppIconName = CATEGORY_ICON_MAP[categoryKey] || 'tag';
  const heroCoverUrl = getTripCoverImage({
    title: resolvedTripTitle || expense.title || 'Trip',
  });
  const pendingSplitToPay = splits.find(
    (s) => !s.isPaid && isPayer && s.userId && !currentUserIds.has(String(s.userId)),
  );
  const myPendingSplit = splits.find(
    (s) => !s.isPaid && !isPayer && s.userId && currentUserIds.has(String(s.userId)),
  );

  const handleArchive = () => {
    showConfirmDialog({
      title: 'Archive Expense',
      message: 'This expense will be moved to the archive and removed from active balances.',
      confirmLabel: 'Archive',
      destructive: true,
      onConfirm: () => {
        archiveExpense(expense._id, {
          onSuccess: () => {
            showToast.success('Archived', 'Expense moved to archive.');
            router.back();
          },
          onError: (err: unknown) => {
            showToast.error(
              'Archive Failed',
              err instanceof Error ? err.message : 'Failed to archive expense.',
            );
          },
        });
      },
    });
  };

  const handleUnarchive = () => {
    showConfirmDialog({
      title: 'Unarchive Expense',
      message: 'This expense will be restored and its balances re-applied.',
      confirmLabel: 'Unarchive',
      onConfirm: () => {
        unarchiveExpense(expense._id, {
          onSuccess: () => {
            showToast.success('Unarchived', 'Expense restored to active ledger.');
            void refetch();
          },
          onError: (err: unknown) => {
            showToast.error(
              'Restore Failed',
              err instanceof Error ? err.message : 'Failed to unarchive expense.',
            );
          },
        });
      },
    });
  };

  const handleDelete = () => {
    showConfirmDialog({
      title: 'Delete Permanently',
      message: 'This action cannot be undone. Are you sure?',
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: () => {
        deletePermanent(expense._id, {
          onSuccess: () => {
            showToast.success('Deleted', 'Expense permanently deleted.');
            router.push(resolvedTripId ? `/trips/${resolvedTripId}/expenses` : '/expenses');
          },
          onError: (err: unknown) => {
            showToast.error(
              'Delete Failed',
              err instanceof Error ? err.message : 'Failed to delete expense.',
            );
          },
        });
      },
    });
  };

  const handleMarkPaid = (targetUserId: string) => {
    markPaid(
      { expenseId: expense._id, userId: targetUserId },
      {
        onSuccess: (res) => {
          if (res?.isFullySettled) {
            showToast.success('Settled', 'All Settled! This expense is now fully settled.');
          } else {
            showToast.success('Updated', 'Split marked as paid.');
          }
          void refetch();
        },
        onError: (err: unknown) => {
          showToast.error(
            'Failed',
            err instanceof Error ? err.message : 'Unable to mark split paid.',
          );
        },
      },
    );
  };

  const handleAddComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim()) return;
    addComment(
      { expenseId: expense._id, content: commentText.trim() },
      {
        onSuccess: () => {
          setCommentText('');
          void refetch();
        },
        onError: (err: unknown) => {
          showToast.error(
            'Comment Failed',
            err instanceof Error ? err.message : 'Unable to post comment.',
          );
        },
      },
    );
  };

  const handleDeleteComment = (commentId: string) => {
    deleteComment(
      { expenseId: expense._id, commentId },
      {
        onSuccess: () => {
          void refetch();
        },
        onError: (err: unknown) => {
          showToast.error(
            'Delete Failed',
            err instanceof Error ? err.message : 'Unable to delete comment.',
          );
        },
      },
    );
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => router.back()}
            leftIcon={<AppIcon name="arrow-left" size={18} />}
          >
            Back
          </Button>
          <Typography variant="h1" weight="bold" color="textPrimary">
            Expense Details
          </Typography>
        </div>

        <div className="hidden sm:flex items-center gap-2">
          {isArchived ? (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={handleUnarchive}
                isLoading={isUnarchiving}
                leftIcon={<AppIcon name="refresh-cw" size={16} />}
              >
                Unarchive
              </Button>
              <Button
                variant="danger"
                size="sm"
                onClick={handleDelete}
                isLoading={isDeleting}
                leftIcon={<AppIcon name="trash-2" size={16} />}
              >
                Delete
              </Button>
            </>
          ) : isSettledProtected ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setProposedAmountInput(String(amountLocal));
                setCorrectionReason('');
                setCorrectionModalOpen(true);
              }}
              leftIcon={<AppIcon name="edit" size={16} />}
            >
              Request correction
            </Button>
          ) : (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={handleArchive}
                isLoading={isArchiving}
                leftIcon={<AppIcon name="package" size={16} />}
              >
                Archive
              </Button>
              {resolvedTripId && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    router.push(
                      `/trips/${resolvedTripId}/expenses/edit?expenseId=${encodeURIComponent(expense._id)}`,
                    )
                  }
                  leftIcon={<AppIcon name="edit" size={16} />}
                >
                  Edit
                </Button>
              )}
              <Button
                variant="danger"
                size="sm"
                onClick={handleDelete}
                isLoading={isDeleting}
                leftIcon={<AppIcon name="trash-2" size={16} />}
              >
                Delete
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Bento 2-column Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left Column */}
        <div className="space-y-5 lg:col-span-7">
          {/* Atmospheric Expense Hero Card */}
          <GlassCard variant="prominent" padding="none" className="relative overflow-hidden">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-0 w-full sm:w-[68%] overflow-hidden"
              style={{
                maskImage:
                  'linear-gradient(to left, black 25%, rgba(0,0,0,0.45) 62%, transparent 98%)',
                WebkitMaskImage:
                  'linear-gradient(to left, black 25%, rgba(0,0,0,0.45) 62%, transparent 98%)',
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={heroCoverUrl}
                alt=""
                className="h-full w-full object-cover opacity-50 sm:opacity-70"
              />
              <div
                className="absolute inset-0"
                style={{
                  background:
                    'linear-gradient(to right, var(--token-semantic-colors-surface-raised) 0%, color-mix(in oklab, var(--token-semantic-colors-surface-raised) 45%, transparent) 60%, transparent 100%)',
                }}
              />
            </div>

            <div className="relative z-10 space-y-4 p-4 sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    aria-hidden="true"
                    className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border"
                    style={{
                      backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
                      borderColor:
                        'color-mix(in oklab, var(--token-semantic-colors-interaction-primary-default) 32%, transparent)',
                      color: 'var(--token-semantic-colors-interaction-primary-default)',
                    }}
                  >
                    <AppIcon name={categoryIcon} size={20} />
                  </div>
                  <div className="min-w-0">
                    <Typography variant="h2" weight="bold" color="textPrimary" truncate>
                      {expense.title}
                    </Typography>
                    <Typography variant="caption" color="textSecondary" truncate>
                      {categoryMeta.label}
                    </Typography>
                  </div>
                </div>

                {isArchived ? (
                  <Badge variant="warning" size="sm">
                    <AppIcon name="package" size={12} />
                    <span>Archived</span>
                  </Badge>
                ) : isSettled ? (
                  <Badge variant="success" size="sm">
                    <AppIcon name="check-circle" size={12} />
                    <span>Settled</span>
                  </Badge>
                ) : (
                  <Badge variant="warning" size="sm">
                    <AppIcon name="clock" size={12} />
                    <span>Unsettled</span>
                  </Badge>
                )}
              </div>

              <div className="space-y-1">
                <Typography variant="display" weight="bold" color="textPrimary" className="tabular-nums">
                  {formatCurrency(amountLocal, localCurrency)}
                </Typography>
                {isForeign ? (
                  <Typography variant="caption" color="textSecondary">
                    Converted base: {formatCurrency(amountBase, baseCurrency)}
                  </Typography>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div
                  className="inline-flex items-center gap-1.5 text-xs font-medium"
                  style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                >
                  <AppIcon name="calendar" size={14} />
                  <span>{formatDate(expense.date)}</span>
                  {resolvedTripTitle ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={() => resolvedTripId && router.push(`/trips/${resolvedTripId}`)}
                        className="font-semibold hover:underline cursor-pointer"
                        style={{ color: 'var(--token-semantic-colors-text-link)' }}
                      >
                        {resolvedTripTitle}
                      </button>
                    </>
                  ) : null}
                </div>
                {resolvedTripId && !resolvedTripTitle ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => router.push(`/trips/${resolvedTripId}`)}
                    rightIcon={<AppIcon name="arrow-right" size={13} />}
                  >
                    View Trip
                  </Button>
                ) : null}
              </div>

              {totalSplits > 0 ? (
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between text-xs">
                    <Typography variant="caption" color="textSecondary">
                      Settlement Progress
                    </Typography>
                    <Typography
                      variant="caption"
                      weight="semibold"
                      color="textPrimary"
                      className="tabular-nums"
                    >
                      {paidSplits} / {totalSplits} settled ({settlementProgress}%)
                    </Typography>
                  </div>
                  <ProgressBar
                    progress={settlementProgress / 100}
                    variant={isSettled ? 'success' : 'accent'}
                  />
                </div>
              ) : null}
            </div>
          </GlassCard>

          {/* Paid By & Category 2-Column Strip */}
          <GlassCard variant="medium" padding="none">
            <div className="grid grid-cols-2 items-center">
              <div className="flex items-center gap-3 p-3.5 min-w-0">
                <span
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-bold"
                  style={{
                    backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
                    color: 'var(--token-semantic-colors-interaction-primary-default)',
                  }}
                >
                  {getInitials(expense.paidByName || 'Member')}
                </span>
                <div className="min-w-0">
                  <Typography variant="caption" color="textTertiary">
                    Paid by
                  </Typography>
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Typography variant="bodySm" weight="bold" color="textPrimary" truncate>
                      {expense.paidByName || expense.paidBy}
                    </Typography>
                    {isPayer ? <Badge variant="success" size="sm" label="You" /> : null}
                  </div>
                </div>
              </div>

              <div
                className="flex items-center gap-3 border-l p-3.5 min-w-0"
                style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
              >
                <div
                  aria-hidden="true"
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                  style={{
                    backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                    color: 'var(--token-semantic-colors-interaction-primary-default)',
                  }}
                >
                  <AppIcon name={categoryIcon} size={18} />
                </div>
                <div className="min-w-0">
                  <Typography variant="caption" color="textTertiary">
                    Category · {(expense.splitMethod || 'equal').toUpperCase()}
                  </Typography>
                  <Typography variant="bodySm" weight="bold" color="textPrimary" truncate>
                    {categoryMeta.label}
                  </Typography>
                </div>
              </div>
            </div>
          </GlassCard>

          {/* Split Breakdown Matrix */}
          <GlassCard variant="medium" padding="md" className="space-y-4">
            <div className="flex items-center justify-between">
              <Typography variant="h3" weight="bold" color="textPrimary">
                Split Breakdown ({splits.length})
              </Typography>
              <Badge variant="info" size="sm">
                {(expense.splitMethod || 'equal').toUpperCase()}
              </Badge>
            </div>

            {splits.length === 0 ? (
              <Typography variant="body" color="textSecondary">
                Recorded as a personal expense with no shared splits.
              </Typography>
            ) : (
              <div className="space-y-2.5">
                {splits.map((split: ISplit) => {
                  const isCurrentUser = split.userId === user?._id;
                  const canMarkPaid = !split.isPaid && isPayer && !isCurrentUser;

                  return (
                    <div
                      key={split.userId}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3"
                      style={{
                        borderColor: 'var(--token-semantic-colors-border-subtle)',
                        backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                      }}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold"
                          style={{
                            backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
                            color: 'var(--token-semantic-colors-interaction-primary-default)',
                          }}
                        >
                          {getInitials(split.displayName || 'Member')}
                        </span>
                        <div className="min-w-0">
                          <Typography variant="bodySm" weight="semibold" color="textPrimary" truncate>
                            {split.displayName || 'Member'}
                            {isCurrentUser ? ' (You)' : ''}
                          </Typography>
                          <Typography
                            variant="caption"
                            color="textSecondary"
                            className="tabular-nums"
                          >
                            {formatCurrency(split.amountLocal ?? 0, localCurrency)}
                            {split.percentage !== undefined ? ` · ${split.percentage}%` : ''}
                            {split.shares !== undefined ? ` · ${split.shares} shares` : ''}
                          </Typography>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {split.isPaid ? (
                          <Badge variant="success" size="sm" label="Paid" />
                        ) : (
                          <>
                            {canMarkPaid && (
                              <Button
                                variant="primary"
                                size="sm"
                                isLoading={isMarkingPaid}
                                onClick={() => handleMarkPaid(split.userId)}
                              >
                                Mark Paid
                              </Button>
                            )}
                            {isCurrentUser && !isPayer && (
                              <Button
                                variant="primary"
                                size="sm"
                                onClick={() =>
                                  router.push(
                                    resolvedTripId
                                      ? `/settlements/${resolvedTripId}?expenseId=${encodeURIComponent(expense._id)}`
                                      : '/settlements',
                                  )
                                }
                              >
                                Pay Now
                              </Button>
                            )}
                            {!canMarkPaid && !(isCurrentUser && !isPayer) && (
                              <Badge variant="outline" size="sm" label="Pending" />
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {pendingSplitToPay ? (
              <Button
                variant="primary"
                size="lg"
                fullWidth
                isLoading={isMarkingPaid}
                onClick={() => handleMarkPaid(pendingSplitToPay.userId)}
                leftIcon={<AppIcon name="check-circle" size={18} />}
                style={{ borderRadius: 'var(--token-semantic-radii-pill)' }}
              >
                Mark {pendingSplitToPay.displayName || 'Split'} as Paid
              </Button>
            ) : myPendingSplit ? (
              <Button
                variant="primary"
                size="lg"
                fullWidth
                onClick={() =>
                  router.push(
                    resolvedTripId
                      ? `/settlements/${resolvedTripId}?expenseId=${encodeURIComponent(expense._id)}`
                      : '/settlements',
                  )
                }
                leftIcon={<AppIcon name="check-circle" size={18} />}
                style={{ borderRadius: 'var(--token-semantic-radii-pill)' }}
              >
                Settle Your Share Now
              </Button>
            ) : null}
          </GlassCard>
        </div>

        {/* Right Column */}
        <div className="space-y-5 lg:col-span-5">
          {/* Transaction Meta Card */}
          <GlassCard variant="medium" padding="md" className="space-y-3">
            <Typography variant="h3" weight="bold" color="textPrimary">
              Transaction Information
            </Typography>

            <div className="divide-y" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
              <div className="flex items-center justify-between py-2.5">
                <Typography variant="caption" color="textSecondary">
                  Paid by
                </Typography>
                <Typography variant="bodySm" weight="semibold" color="textPrimary">
                  {expense.paidByName || expense.paidBy}
                </Typography>
              </div>

              <div className="flex items-center justify-between py-2.5">
                <Typography variant="caption" color="textSecondary">
                  Date
                </Typography>
                <Typography variant="bodySm" weight="medium" color="textPrimary">
                  {formatDate(expense.date)}
                </Typography>
              </div>

              <div className="flex items-center justify-between py-2.5">
                <Typography variant="caption" color="textSecondary">
                  Split Method
                </Typography>
                <Typography variant="bodySm" weight="medium" color="textPrimary">
                  {(expense.splitMethod || 'equal').toUpperCase()}
                </Typography>
              </div>

              {expense.stopTitle && (
                <div className="flex items-center justify-between py-2.5">
                  <Typography variant="caption" color="textSecondary">
                    Stop
                  </Typography>
                  <Typography variant="bodySm" weight="medium" color="textPrimary">
                    {expense.stopTitle}
                  </Typography>
                </div>
              )}
            </div>

            {displayNote !== null && (
              <div
                className="rounded-xl border p-3"
                style={{
                  borderColor: 'var(--token-semantic-colors-border-subtle)',
                  backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                }}
              >
                <Typography variant="caption" weight="semibold" color="textSecondary">
                  Notes
                </Typography>
                <Typography variant="bodySm" color="textPrimary" className="mt-1">
                  {displayNote}
                </Typography>
              </div>
            )}

            {expense.tags && expense.tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {expense.tags.map((tag) => (
                  <Badge key={tag} variant="info" size="sm">
                    #{tag}
                  </Badge>
                ))}
              </div>
            )}

            {primaryReceiptUrl && (
              <Button
                variant="outline"
                size="sm"
                className="w-full"
                onClick={() => setShowReceiptModal(true)}
                leftIcon={<AppIcon name="image" size={16} />}
              >
                View Attached Receipt
              </Button>
            )}
          </GlassCard>

          <ExpenseAuditHistoryPanel expenseId={expenseId} tripId={resolvedTripId} />

          {/* Comments Discussion Feed */}
          <GlassCard variant="medium" padding="md" className="space-y-4">
            <div className="flex items-center gap-2">
              <AppIcon
                name="mail"
                size={16}
                color="var(--token-semantic-colors-interaction-primary-default)"
              />
              <Typography variant="h3" weight="bold" color="textPrimary">
                Comments ({comments.length})
              </Typography>
            </div>

            <div className="space-y-2.5">
              {comments.length === 0 ? (
                <Typography variant="caption" color="textSecondary">
                  No comments yet. Leave a note for trip members below.
                </Typography>
              ) : (
                comments.map((comment, index) => {
                  const cid = comment._id || comment.id || String(index);
                  const author =
                    comment.authorName || comment.user?.displayName || 'Trip Member';
                  const body = comment.text || comment.content || '';
                  const isOwn = comment.userId === user?._id;
                  return (
                    <div
                      key={cid}
                      className="rounded-xl border p-3"
                      style={{
                        borderColor: 'var(--token-semantic-colors-border-subtle)',
                        backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                      }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold"
                            style={{
                              backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
                              color: 'var(--token-semantic-colors-interaction-primary-default)',
                            }}
                          >
                            {getInitials(author)}
                          </span>
                          <div className="min-w-0">
                            <Typography variant="caption" weight="semibold" color="textPrimary">
                              {author}
                            </Typography>
                            <Typography variant="bodySm" color="textSecondary" className="mt-0.5">
                              {body}
                            </Typography>
                          </div>
                        </div>
                        {isOwn && (comment._id || comment.id) && (
                          <button
                            type="button"
                            onClick={() => handleDeleteComment(comment._id || comment.id || '')}
                            aria-label="Delete comment"
                            className="p-1 cursor-pointer"
                            style={{ color: 'var(--token-semantic-colors-feedback-danger)' }}
                          >
                            <AppIcon name="trash-2" size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <form onSubmit={handleAddComment} className="flex items-center gap-2">
              <div className="flex-1">
                <Input
                  placeholder="Add a comment..."
                  value={commentText}
                  onChangeText={setCommentText}
                />
              </div>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                isLoading={isAddingComment}
                aria-label="Send comment"
                leftIcon={<AppIcon name="send" size={14} />}
                style={{ borderRadius: 'var(--token-semantic-radii-pill)' }}
              >
                Send
              </Button>
            </form>
          </GlassCard>

          {isSettledProtected && (
            <GlassCard variant="subtle" padding="md" className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <Typography variant="bodySm" weight="bold" color="textPrimary">
                    Protected by Confirmed Settlement
                  </Typography>
                  <Typography variant="caption" color="textSecondary">
                    Original records stay intact in history. To fix an amount, request a mutually approved correction adjustment.
                  </Typography>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setProposedAmountInput(String(amountLocal));
                    setCorrectionReason('');
                    setCorrectionModalOpen(true);
                  }}
                >
                  Request correction
                </Button>
              </div>

              {(correctionData?.requests ?? []).length > 0 && (
                <div className="space-y-2 border-t pt-2.5" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
                  <Typography variant="caption" weight="bold" color="textSecondary">
                    CORRECTION REQUESTS
                  </Typography>
                  {(correctionData?.requests ?? []).map((req) => {
                    const canReview =
                      req.status === 'pending' &&
                      !currentUserIds.has(req.requestedBy) &&
                      (req.requiredApprovers.some((id) => currentUserIds.has(id)) || req.requiredApprovers.length === 0);
                    return (
                      <div
                        key={req.requestId}
                        className="rounded-xl border p-2.5 space-y-1.5"
                        style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <Typography variant="caption" weight="semibold" color="textPrimary">
                            {req.requestedByName}: {formatCurrency(req.originalAmountLocal, req.localCurrency)} →{' '}
                            {formatCurrency(req.proposedAmountLocal, req.localCurrency)}
                          </Typography>
                          <Badge
                            size="sm"
                            variant={
                              req.status === 'approved'
                                ? 'success'
                                : req.status === 'rejected'
                                  ? 'danger'
                                  : 'warning'
                            }
                            label={req.status}
                          />
                        </div>
                        <Typography variant="caption" color="textSecondary">
                          {req.reason}
                        </Typography>
                        {canReview && (
                          <div className="flex gap-2 pt-1">
                            <Button
                              size="sm"
                              variant="primary"
                              loading={respondCorrectionMutation.isPending}
                              onClick={() =>
                                respondCorrectionMutation.mutate({
                                  requestId: req.requestId,
                                  decision: 'approve',
                                })
                              }
                            >
                              Approve Adjustment
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              loading={respondCorrectionMutation.isPending}
                              onClick={() =>
                                respondCorrectionMutation.mutate({
                                  requestId: req.requestId,
                                  decision: 'reject',
                                })
                              }
                            >
                              Decline
                            </Button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {(correctionData?.adjustments ?? []).length > 0 && (
                <div className="space-y-1.5 border-t pt-2.5" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
                  <Typography variant="caption" weight="bold" color="textSecondary">
                    RECORDED ADJUSTMENTS
                  </Typography>
                  {(correctionData?.adjustments ?? []).map((adj) => (
                    <div key={adj._id} className="flex items-center justify-between text-xs">
                      <button
                        type="button"
                        onClick={() => router.push(`/expenses/${adj._id}`)}
                        className="font-medium underline cursor-pointer"
                        style={{ color: 'var(--token-semantic-colors-accent)' }}
                      >
                        {adj.title}
                      </button>
                      <span className="tabular-nums font-semibold">
                        {formatCurrency(adj.amountLocal, adj.localCurrency)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </GlassCard>
          )}

          {/* Mobile Quick Management Bar (Edit / Archive / Delete OR Request Correction) */}
          {isSettledProtected && !isArchived ? (
            <div className="sm:hidden">
              <Button
                variant="outline"
                fullWidth
                size="sm"
                onClick={() => {
                  setProposedAmountInput(String(amountLocal));
                  setCorrectionReason('');
                  setCorrectionModalOpen(true);
                }}
                leftIcon={<AppIcon name="edit" size={16} />}
              >
                Request correction
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2.5 sm:hidden">
              {resolvedTripId ? (
                <GlassCard
                  variant="subtle"
                  padding="sm"
                  interactive
                  onPress={() =>
                    router.push(
                      `/trips/${resolvedTripId}/expenses/edit?expenseId=${encodeURIComponent(expense._id)}`,
                    )
                  }
                  className="flex flex-col items-center justify-center gap-1 text-center"
                >
                  <AppIcon name="edit" size={16} color="var(--token-semantic-colors-text-secondary)" />
                  <Typography variant="caption" weight="semibold" color="textSecondary">
                    Edit
                  </Typography>
                </GlassCard>
              ) : null}

              <GlassCard
                variant="subtle"
                padding="sm"
                interactive
                onPress={isArchived ? handleUnarchive : handleArchive}
                className="flex flex-col items-center justify-center gap-1 text-center"
              >
                <AppIcon
                  name={isArchived ? 'refresh-cw' : 'package'}
                  size={16}
                  color="var(--token-semantic-colors-text-secondary)"
                />
                <Typography variant="caption" weight="semibold" color="textSecondary">
                  {isArchived ? 'Restore' : 'Archive'}
                </Typography>
              </GlassCard>

              <GlassCard
                variant="subtle"
                padding="sm"
                interactive
                onPress={handleDelete}
                className="flex flex-col items-center justify-center gap-1 text-center"
              >
                <AppIcon
                  name="trash-2"
                  size={16}
                  color="var(--token-semantic-colors-feedback-danger)"
                />
                <Typography variant="caption" weight="semibold" color="danger">
                  Delete
                </Typography>
              </GlassCard>
            </div>
          )}
        </div>
      </div>

      {/* Request Correction Modal for Settled Expenses */}
      <Modal
        isOpen={correctionModalOpen}
        onClose={() => setCorrectionModalOpen(false)}
        title="Request Expense Correction"
        description="This expense is covered by a confirmed settlement. If participants approve, a separate linked adjustment will be recorded while keeping historical records intact."
      >
        <div className="space-y-4">
          <Input
            label={`Corrected Total Amount (${localCurrency})`}
            type="number"
            step="0.01"
            min="0"
            value={proposedAmountInput}
            onChangeText={setProposedAmountInput}
          />
          <Input
            label="Reason for Correction"
            placeholder="e.g. Cab toll was actually ₹700 instead of ₹900"
            value={correctionReason}
            onChangeText={setCorrectionReason}
            required
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCorrectionModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              isLoading={createCorrectionMutation.isPending}
              onClick={() => {
                const numeric = Number.parseFloat(proposedAmountInput);
                if (!Number.isFinite(numeric) || numeric < 0) {
                  showToast.warning('Invalid Amount', 'Enter a valid proposed amount.');
                  return;
                }
                if (!correctionReason.trim()) {
                  showToast.warning('Reason Required', 'Explain why this settled expense needs an adjustment.');
                  return;
                }
                createCorrectionMutation.mutate({
                  proposedAmountLocal: numeric,
                  reason: correctionReason.trim(),
                });
              }}
            >
              Submit Request
            </Button>
          </div>
        </div>
      </Modal>

      {/* Receipt Preview Modal */}
      {primaryReceiptUrl && (
        <Modal
          isOpen={showReceiptModal}
          onClose={() => setShowReceiptModal(false)}
          title="Attached Receipt"
          size="lg"
        >
          <div className="flex justify-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={primaryReceiptUrl}
              alt={`Receipt for ${expense.title}`}
              className="max-h-96 rounded-xl object-contain"
            />
          </div>
        </Modal>
      )}
    </div>
  );
}
