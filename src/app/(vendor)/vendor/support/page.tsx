'use client';

import React, { useState } from 'react';
import {
  useCloseVendorSupportTicket,
  useCreateVendorSupportTicket,
  useReplyVendorSupportTicket,
  useVendorBusinessesSummary,
  useVendorSupportTicketDetail,
  useVendorSupportTicketsPaged,
} from '@/hooks/useLocal';
import { formatDate } from '@/lib/formatters';
import { showToast } from '@/stores/toast.store';
import type { SupportTicketCategory } from '@/types/local.types';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import {
  ChipFilterStrip,
  PageHeader,
} from '@/design-system/components/CompactShellPrimitives';
import { EmptyState, RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
import { Input } from '@/design-system/components/Input';
import { Modal } from '@/design-system/components/Modal';
import { Typography } from '@/design-system/components/Typography';

type TicketFilter = 'ALL' | 'open' | 'awaiting_user' | 'resolved' | 'closed';

function ticketBadgeVariant(status?: string) {
  const s = String(status || '').toLowerCase();
  if (s === 'resolved') return 'success' as const;
  if (s === 'closed') return 'neutral' as const;
  if (s === 'awaiting_user' || s === 'in_progress') return 'warning' as const;
  return 'danger' as const;
}

export default function VendorSupportPage() {
  const [statusFilter, setStatusFilter] = useState<TicketFilter>('ALL');
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);

  const [category, setCategory] = useState<SupportTicketCategory>('kyc');
  const [priority, setPriority] = useState<'low' | 'normal' | 'high' | 'urgent'>('normal');
  const [businessId, setBusinessId] = useState('');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [replyBody, setReplyBody] = useState('');
  const [replyClientId, setReplyClientId] = useState<string | null>(null);

  const {
    data: ticketsPage,
    isLoading,
    isError: ticketsError,
    isFetching: ticketsFetching,
    refetch: refetchTickets,
  } = useVendorSupportTicketsPaged({
    status: statusFilter,
    page,
    limit: 20,
  });
  const tickets = ticketsPage?.items ?? [];
  const pagination = ticketsPage?.pagination;
  const totalPages = Math.max(1, pagination?.totalPages ?? 1);
  const totalTickets = pagination?.total ?? tickets.length;

  const { data: bizSummary } = useVendorBusinessesSummary({ page: 1, limit: 50 });
  const businesses = bizSummary?.items ?? [];
  const {
    data: activeTicket,
    isLoading: loadingDetail,
    isError: detailError,
    isFetching: detailFetching,
    refetch: refetchDetail,
  } = useVendorSupportTicketDetail(selectedTicketId || undefined);

  const createTicket = useCreateVendorSupportTicket();
  const replyTicket = useReplyVendorSupportTicket();
  const closeTicket = useCloseVendorSupportTicket();

  const closeThreadModal = () => {
    setSelectedTicketId(null);
    setReplyBody('');
    setReplyClientId(null);
  };

  const openThreadModal = (ticketId: string) => {
    setReplyBody('');
    setReplyClientId(null);
    setSelectedTicketId(ticketId);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (subject.trim().length < 4 || description.trim().length < 10) {
      showToast.warning('More Detail Needed', 'Enter a subject (4+ chars) and description (10+ chars).');
      return;
    }
    try {
      await createTicket.mutateAsync({
        ...(businessId ? { businessId } : {}),
        category,
        priority,
        subject: subject.trim(),
        description: description.trim(),
      });
      setCreateOpen(false);
      setSubject('');
      setDescription('');
      showToast.success('Ticket Created', 'Wakeru Partner Support received your request.');
    } catch (err) {
      showToast.fromError(err, 'Could not create ticket');
    }
  };

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = replyBody.trim();
    if (!selectedTicketId || trimmed.length < 2) return;
    const idempotencyKey =
      replyClientId ||
      (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `rep_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`);
    if (!replyClientId) {
      setReplyClientId(idempotencyKey);
    }
    try {
      await replyTicket.mutateAsync({
        ticketId: selectedTicketId,
        body: trimmed,
        clientMessageId: idempotencyKey,
      });
      setReplyBody('');
      setReplyClientId(null);
      showToast.success('Reply Sent', 'Support team notified.');
    } catch (err) {
      showToast.fromError(err, 'Reply Failed');
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <PageHeader
        pattern
        eyebrow="Partner Support & Disputes"
        title="Support Tickets"
        subtitle="Track KYC questions, payout settlement inquiries, and booking disputes."
        actions={
          <Button variant="primary" size="sm" onClick={() => setCreateOpen(true)}>
            + New Support Ticket
          </Button>
        }
      />

      <ChipFilterStrip<TicketFilter>
        ariaLabel="Filter support tickets by status"
        options={[
          { key: 'ALL', label: 'All Tickets' },
          { key: 'open', label: 'Open' },
          { key: 'awaiting_user', label: 'Needs Reply' },
          { key: 'resolved', label: 'Resolved' },
          { key: 'closed', label: 'Closed' },
        ]}
        activeKey={statusFilter}
        onChange={(nextStatus) => {
          setStatusFilter(nextStatus);
          setPage(1);
        }}
      />

      {isLoading ? (
        <Skeleton height={180} />
      ) : ticketsError ? (
        <RetryErrorState
          title="Could not load support tickets"
          message="Your support ticket list could not be loaded. Please retry."
          isRetrying={ticketsFetching}
          onRetry={() => void refetchTickets()}
        />
      ) : tickets.length === 0 ? (
        <Card variant="outlined" padding="md">
          <EmptyState
            compact
            contained={false}
            icon="help-circle"
            title="No Support Tickets"
            description="Need help with verification, payouts, or a guest dispute? Open a ticket anytime."
            actionLabel="Open Ticket"
            onAction={() => setCreateOpen(true)}
          />
        </Card>
      ) : (
        <div className="space-y-2.5">
          {tickets.map((t) => (
            <Card key={t.id} variant="outlined" padding="sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs text-tertiary">{t.ticketNumber}</span>
                    <Badge variant={ticketBadgeVariant(t.status)} size="sm">
                      {String(t.status).replace(/_/g, ' ')}
                    </Badge>
                    <Badge variant="neutral" size="sm">
                      {String(t.category).replace(/_/g, ' ')}
                    </Badge>
                    <Badge variant={t.priority === 'urgent' || t.priority === 'high' ? 'warning' : 'neutral'} size="sm">
                      {t.priority}
                    </Badge>
                  </div>
                  <Typography variant="body" weight="semibold" color="textPrimary">
                    {t.subject}
                  </Typography>
                  <Typography variant="caption" color="textSecondary" className="line-clamp-1">
                    {t.description}
                  </Typography>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-tertiary">
                    {formatDate(t.updatedAt || t.createdAt)}
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => openThreadModal(t.id)}
                  >
                    Open Thread
                  </Button>
                </div>
              </div>
            </Card>
          ))}
          {totalPages > 1 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <span className="text-xs text-secondary tabular-nums">
                Page {page} of {totalPages} · {totalTickets} total
              </span>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page <= 1 || ticketsFetching}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page >= totalPages || ticketsFetching}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      )}

      {/* Create Ticket Modal */}
      <Modal
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Open Support Ticket"
        size="lg"
      >
        <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="tkt-category" className="block text-xs font-semibold text-secondary mb-1">
                Category
              </label>
              <select
                id="tkt-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as SupportTicketCategory)}
                className="w-full rounded-md border border-default bg-surface px-3 py-2 text-sm text-primary"
              >
                <option value="kyc">KYC &amp; Verification</option>
                <option value="payout">Payouts &amp; Tax</option>
                <option value="booking_dispute">Booking Dispute</option>
                <option value="listing">Listing / Services</option>
                <option value="technical">Technical Issue</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label htmlFor="tkt-priority" className="block text-xs font-semibold text-secondary mb-1">
                Priority
              </label>
              <select
                id="tkt-priority"
                value={priority}
                onChange={(e) =>
                  setPriority(e.target.value as 'low' | 'normal' | 'high' | 'urgent')
                }
                className="w-full rounded-md border border-default bg-surface px-3 py-2 text-sm text-primary"
              >
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
            <div>
              <label htmlFor="tkt-biz" className="block text-xs font-semibold text-secondary mb-1">
                Related Listing
              </label>
              <select
                id="tkt-biz"
                value={businessId}
                onChange={(e) => setBusinessId(e.target.value)}
                className="w-full rounded-md border border-default bg-surface px-3 py-2 text-sm text-primary"
              >
                <option value="">General Account</option>
                {businesses.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.businessName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <Input
            label="Subject *"
            placeholder="Brief summary of the issue..."
            value={subject}
            onChangeText={setSubject}
            required
          />

          <div>
            <label htmlFor="tkt-desc" className="block text-xs font-semibold text-secondary mb-1">
              Details *
            </label>
            <textarea
              id="tkt-desc"
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Include booking reference, payout batch ID, or error details..."
              className="w-full rounded-md border border-default bg-surface px-3 py-2 text-sm text-primary"
              required
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" isLoading={createTicket.isPending}>
              Submit Ticket
            </Button>
          </div>
        </form>
      </Modal>

      {/* Ticket Thread Modal */}
      <Modal
        isOpen={Boolean(selectedTicketId)}
        onClose={closeThreadModal}
        title={activeTicket ? `${activeTicket.ticketNumber} · ${activeTicket.subject}` : 'Support Thread'}
        size="lg"
      >
        {detailError ? (
          <RetryErrorState
            title="Could not load support thread"
            message="Failed to fetch messages for this ticket. Please retry."
            isRetrying={detailFetching}
            onRetry={() => void refetchDetail()}
          />
        ) : loadingDetail || !activeTicket ? (
          <Skeleton height={160} />
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3 border-default">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={ticketBadgeVariant(activeTicket.status)} size="sm">
                  {String(activeTicket.status).replace(/_/g, ' ')}
                </Badge>
                <span className="text-xs text-secondary capitalize">
                  {String(activeTicket.category).replace(/_/g, ' ')} · {activeTicket.priority}
                </span>
              </div>
              {activeTicket.status !== 'closed' ? (
                <Button
                  size="sm"
                  variant="outline"
                  isLoading={closeTicket.isPending}
                  onClick={() =>
                    closeTicket.mutate(activeTicket.id, {
                      onSuccess: () => showToast.info('Ticket Closed', 'Marked as closed.'),
                    })
                  }
                >
                  Mark Closed
                </Button>
              ) : null}
            </div>

            {activeTicket.resolutionNote ? (
              <div className="rounded-lg border border-feedback-success bg-feedback-success p-3 text-xs text-primary">
                <strong>Resolution Summary:</strong> {activeTicket.resolutionNote}
              </div>
            ) : null}

            <div className="max-h-72 overflow-y-auto space-y-2.5 pr-1">
              {(activeTicket.messages ?? []).map((msg) => (
                <div
                  key={msg.id}
                  className="rounded-lg border p-3 text-xs space-y-1"
                  style={{
                    borderColor: 'var(--token-semantic-colors-border-light)',
                    backgroundColor:
                      msg.senderType === 'admin'
                        ? 'var(--token-semantic-colors-interaction-primary-soft)'
                        : undefined,
                  }}
                >
                  <div className="flex items-center justify-between text-[11px] text-secondary">
                    <span className="font-semibold text-primary">
                      {msg.senderName || msg.senderType.toUpperCase()}
                    </span>
                    <span>{formatDate(msg.createdAt)}</span>
                  </div>
                  <p className="whitespace-pre-wrap text-primary">{msg.body}</p>
                </div>
              ))}
            </div>

            {activeTicket.status !== 'closed' ? (
              <form onSubmit={(e) => void handleReply(e)} className="space-y-2 border-t pt-3 border-default">
                <textarea
                  rows={3}
                  value={replyBody}
                  onChange={(e) => {
                    setReplyBody(e.target.value);
                    if (replyClientId) setReplyClientId(null);
                  }}
                  placeholder="Write a reply to Wakeru Support..."
                  className="w-full rounded-md border border-default bg-surface px-3 py-2 text-sm text-primary"
                />
                <div className="flex justify-end">
                  <Button type="submit" variant="primary" size="sm" isLoading={replyTicket.isPending}>
                    Send Reply
                  </Button>
                </div>
              </form>
            ) : null}
          </div>
        )}
      </Modal>
    </div>
  );
}
