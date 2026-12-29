'use client';

import React, { useState } from 'react';
import {
  useAdminReplySupportTicket,
  useAdminSupportTicketDetail,
  useAdminSupportTicketsPaged,
  useAdminUpdateSupportTicketStatus,
} from '@/hooks/useLocal';
import { formatDate } from '@/lib/formatters';
import { showToast } from '@/stores/toast.store';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import {
  ChipFilterStrip,
  FilterBar,
  PageHeader,
} from '@/design-system/components/CompactShellPrimitives';
import { EmptyState, RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
import { Input } from '@/design-system/components/Input';
import { Modal } from '@/design-system/components/Modal';
import { Typography } from '@/design-system/components/Typography';

type AdminTicketFilter = 'open' | 'in_progress' | 'awaiting_user' | 'resolved' | 'closed' | 'ALL';

export default function AdminSupportPage() {
  const [statusFilter, setStatusFilter] = useState<AdminTicketFilter>('open');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draftsByTicket, setDraftsByTicket] = useState<Record<string, { body: string; isInternal: boolean }>>({});
  const [resolutionNote, setResolutionNote] = useState('');

  const currentDraft = selectedId
    ? (draftsByTicket[selectedId] ?? { body: '', isInternal: false })
    : { body: '', isInternal: false };
  const replyBody = currentDraft.body;
  const isInternal = currentDraft.isInternal;

  const updateCurrentDraft = (patch: Partial<{ body: string; isInternal: boolean }>) => {
    if (!selectedId) return;
    setDraftsByTicket((prev) => ({
      ...prev,
      [selectedId]: {
        body: patch.body ?? prev[selectedId]?.body ?? '',
        isInternal: patch.isInternal ?? prev[selectedId]?.isInternal ?? false,
      },
    }));
  };

  const ticketsQuery = useAdminSupportTicketsPaged({
    status: statusFilter,
    search: search.trim() || undefined,
    page,
    limit: 20,
  });
  const tickets = ticketsQuery.data?.data ?? [];
  const pagination = ticketsQuery.data?.pagination;

  const detailQuery = useAdminSupportTicketDetail(selectedId || undefined);
  const activeTicket = detailQuery.data;

  const replyMutation = useAdminReplySupportTicket();
  const statusMutation = useAdminUpdateSupportTicketStatus();

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || replyBody.trim().length < 2) return;
    try {
      await replyMutation.mutateAsync({
        ticketId: selectedId,
        body: replyBody.trim(),
        isInternal,
      });
      setDraftsByTicket((prev) => {
        const next = { ...prev };
        delete next[selectedId];
        return next;
      });
      showToast.success(
        'Message Posted',
        isInternal
          ? 'Saved internal ops note.'
          : 'Reply saved to ticket. External email delivery is not confirmed synchronously.',
      );
    } catch (err) {
      showToast.fromError(err, 'Reply Failed');
    }
  };

  const handleStatusUpdate = async (nextStatus: string) => {
    if (!selectedId) return;
    try {
      await statusMutation.mutateAsync({
        ticketId: selectedId,
        data: {
          status: nextStatus,
          ...(resolutionNote.trim() ? { resolutionNote: resolutionNote.trim() } : {}),
        },
      });
      showToast.success('Status Updated', `Ticket marked ${nextStatus.replace(/_/g, ' ')}.`);
    } catch (err) {
      showToast.fromError(err, 'Update Failed');
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Operations"
        title="Support Tickets & Disputes"
        subtitle="Review partner KYC escalations, payout issues, and traveler listing reports."
        actions={
          <Button variant="outline" size="sm" onClick={() => void ticketsQuery.refetch()}>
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
        searchPlaceholder="Search ticket number, subject, or email..."
        activeFilterCount={Number(statusFilter !== 'ALL')}
        onResetFilters={() => { setStatusFilter('ALL'); setPage(1); }}
      >
        <ChipFilterStrip<AdminTicketFilter>
          ariaLabel="Support ticket status"
          options={[
            { key: 'open', label: 'Open' },
            { key: 'in_progress', label: 'In Progress' },
            { key: 'awaiting_user', label: 'Awaiting Partner' },
            { key: 'resolved', label: 'Resolved' },
            { key: 'closed', label: 'Closed' },
            { key: 'ALL', label: 'All' },
          ]}
          activeKey={statusFilter}
          onChange={(next) => {
            setStatusFilter(next);
            setPage(1);
          }}
        />
      </FilterBar>

      {ticketsQuery.isLoading ? (
        <Skeleton height={180} />
      ) : ticketsQuery.isError ? (
        <RetryErrorState
          title="Could not load support tickets"
          message={
            ticketsQuery.error instanceof Error && ticketsQuery.error.message
              ? ticketsQuery.error.message
              : 'Failed to load support tickets. Please retry.'
          }
          onRetry={() => void ticketsQuery.refetch()}
        />
      ) : tickets.length === 0 ? (
        <Card variant="outlined" padding="md">
          <EmptyState
            compact
            contained={false}
            icon="help-circle"
            title="Queue Clear"
            description="No support tickets match the selected filters."
          />
        </Card>
      ) : (
        <div className="space-y-2">
          {tickets.map((t) => (
            <Card key={t.id} variant="outlined" padding="sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs text-tertiary">{t.ticketNumber}</span>
                    <Badge
                      variant={
                        t.status === 'resolved'
                          ? 'success'
                          : t.status === 'closed'
                            ? 'neutral'
                            : 'warning'
                      }
                      size="sm"
                    >
                      {String(t.status).replace(/_/g, ' ')}
                    </Badge>
                    <Badge variant="neutral" size="sm">
                      {t.reporterType} · {t.category}
                    </Badge>
                    <Badge variant={t.priority === 'urgent' || t.priority === 'high' ? 'danger' : 'neutral'} size="sm">
                      {t.priority}
                    </Badge>
                  </div>
                  <Typography variant="body" weight="semibold" color="textPrimary">
                    {t.subject}
                  </Typography>
                  <Typography variant="caption" color="textSecondary">
                    {t.reporterEmail || t.reporterVendorId || t.reporterUserId || 'Reporter'} · Updated{' '}
                    {formatDate(t.updatedAt || t.createdAt)}
                  </Typography>
                </div>
                <Button size="sm" variant="primary" onClick={() => {
                  setSelectedId(t.id);
                  setResolutionNote(t.resolutionNote || '');
                }}>
                  Inspect
                </Button>
              </div>
            </Card>
          ))}
          {pagination && pagination.totalPages > 1 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <Button
                size="sm"
                variant="outline"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <Typography variant="caption" color="textSecondary">
                Page {pagination.page} of {pagination.totalPages} · {pagination.total} total
              </Typography>
              <Button
                size="sm"
                variant="outline"
                disabled={page >= pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          ) : null}
        </div>
      )}

      <Modal
        isOpen={Boolean(selectedId)}
        onClose={() => setSelectedId(null)}
        title={activeTicket ? `${activeTicket.ticketNumber} · ${activeTicket.subject}` : 'Ticket Details'}
        size="lg"
      >
        {detailQuery.isLoading ? (
          <Skeleton height={180} />
        ) : detailQuery.isError ? (
          <RetryErrorState
            title="Could not load ticket details"
            message={
              detailQuery.error instanceof Error && detailQuery.error.message
                ? detailQuery.error.message
                : 'Failed to load this support ticket. Please retry.'
            }
            onRetry={() => void detailQuery.refetch()}
          />
        ) : !activeTicket ? (
          <EmptyState
            compact
            contained={false}
            icon="help-circle"
            title="Ticket Not Found"
            description="The selected support ticket is no longer available."
          />
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3 border-default">
              <div className="space-y-0.5 text-xs text-secondary">
                <p>
                  Reporter: <strong className="text-primary">{activeTicket.reporterEmail || activeTicket.reporterType}</strong>
                </p>
                {activeTicket.businessId ? <p>Business ID: {activeTicket.businessId}</p> : null}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(['in_progress', 'resolved', 'closed'] as const).map((st) => (
                  <Button
                    key={st}
                    size="sm"
                    variant={activeTicket.status === st ? 'primary' : 'outline'}
                    isLoading={statusMutation.isPending}
                    onClick={() => void handleStatusUpdate(st)}
                  >
                    {st === 'in_progress' ? 'Mark In Progress' : st === 'resolved' ? 'Resolve' : 'Close'}
                  </Button>
                ))}
              </div>
            </div>

            <Input
              label="Resolution Note (optional, shown on Resolved/Closed)"
              value={resolutionNote}
              onChangeText={setResolutionNote}
              placeholder="Summary of resolution or payout/KYC adjustment..."
            />

            <div className="max-h-64 overflow-y-auto space-y-2 pr-1">
              {(activeTicket.messages ?? []).map((msg) => (
                <div
                  key={msg.id}
                  className="rounded-lg border p-3 text-xs space-y-1"
                  style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
                >
                  <div className="flex items-center justify-between text-[11px] text-secondary">
                    <span className="font-semibold text-primary">
                      {msg.senderName || msg.senderType}
                      {msg.isInternal ? ' (Internal Note)' : ''}
                    </span>
                    <span>{formatDate(msg.createdAt)}</span>
                  </div>
                  <p className="whitespace-pre-wrap text-primary">{msg.body}</p>
                </div>
              ))}
            </div>

            <form onSubmit={(e) => void handleReply(e)} className="space-y-2 border-t pt-3 border-default">
              <textarea
                rows={3}
                value={replyBody}
                onChange={(e) => updateCurrentDraft({ body: e.target.value })}
                placeholder="Write a response or internal ops note..."
                className="w-full rounded-md border border-default bg-surface px-3 py-2 text-sm text-primary"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-xs text-secondary">
                  <input
                    type="checkbox"
                    checked={isInternal}
                    onChange={(e) => updateCurrentDraft({ isInternal: e.target.checked })}
                  />
                  Internal ops note (hidden from partner)
                </label>
                <Button type="submit" variant="primary" size="sm" isLoading={replyMutation.isPending}>
                  Post Message
                </Button>
              </div>
            </form>
          </div>
        )}
      </Modal>
    </div>
  );
}
