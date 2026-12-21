'use client';

import React, { useEffect, useId, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient, type ApiResponse } from '@/api/client';
import { useAuth } from '@/features/auth/AuthContext';
import { showToast } from '@/stores/toast.store';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { Skeleton } from '@/design-system/components/Feedback';
import { Typography } from '@/design-system/components/Typography';

interface ApprovalRecord {
  id: string;
  action: 'create_trip' | 'add_stop' | 'add_itinerary_activity' | 'send_invite' | string;
  targetTripId: string | null;
  clientId: string;
  clientName: string;
  connectionNickname?: string | null;
  status: string;
  expired: boolean;
  expiresAt: string;
  preview: Record<string, unknown>;
}

const ACTION_TITLES: Record<string, string> = {
  update_itinerary_activity: 'Review activity changes',
  reorder_stops: 'Review stop order',
  add_trip_booking: 'Review saved travel record',
  bulk_add_trip_bookings: 'Review saved travel records',
  update_trip_booking: 'Review saved travel changes',
  link_booking_to_trip: 'Review saved booking link',
  move_itinerary_activity: 'Review activity move',
  update_stop: 'Review destination changes',
  update_trip: 'Review trip edits',
  create_trip: 'Approve Trip Creation',
  add_stop: 'Approve Adding Destination Stop',
  add_itinerary_activity: 'Approve Adding Itinerary Activity',
  add_itinerary_activities: 'Approve Adding Itinerary Activities',
  add_expense: 'Approve Adding Shared Expense',
  send_invite: 'Approve Sending Member Invitations',
};

export function McpActionApprovalClient({ approvalId }: { approvalId: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const headingId = useId();
  const statusId = useId();

  const { user, isAuthenticated, isInitialized } = useAuth();
  const [submitting, setSubmitting] = useState<'approve' | 'deny' | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!isInitialized || isAuthenticated) return;
    router.replace(`/login?next=${encodeURIComponent(`/mcp/approvals/${approvalId}`)}`);
  }, [isInitialized, isAuthenticated, approvalId, router]);

  const approvalQuery = useQuery({
    queryKey: ['mcp', 'approval', approvalId],
    enabled: isInitialized && isAuthenticated && Boolean(approvalId),
    retry: false,
    queryFn: async () => {
      const res = await apiClient.get<ApiResponse<ApprovalRecord>>(
        `/mcp/approvals/${encodeURIComponent(approvalId)}`,
        { skipRetry: true },
      );
      return res.data || null;
    },
  });

  const record = approvalQuery.data ?? null;
  const queryError =
    approvalQuery.error instanceof Error ? approvalQuery.error.message : null;
  const errorMsg = actionError || queryError;

  const handleDecision = async (decision: 'approve' | 'deny') => {
    if (!record || submitting) return;
    setSubmitting(decision);
    setActionError(null);
    try {
      await apiClient.post<ApiResponse<{ id: string; status: string }>>(
        `/mcp/approvals/${encodeURIComponent(approvalId)}/decision`,
        { decision },
        { skipRetry: true },
      );
      await queryClient.invalidateQueries({ queryKey: ['mcp', 'approval', approvalId] });
      showToast.success(
        decision === 'approve' ? 'Action Approved' : 'Action Denied',
        decision === 'approve'
          ? 'Return to your AI client to complete this step.'
          : 'The requested change was cancelled.',
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Approval update failed.';
      setActionError(msg);
      showToast.error('Approval Failed', msg);
    } finally {
      setSubmitting(null);
    }
  };

  if (!isInitialized || !isAuthenticated) {
    return (
      <main className="mx-auto max-w-xl px-4 py-12 space-y-4">
        <Skeleton height={48} />
        <Skeleton height={240} />
      </main>
    );
  }

  const title = record ? ACTION_TITLES[record.action] || `Approve ${record.action}` : 'Confirm AI Action';
  const preview = record?.preview || {};
  const previewTrip =
    preview.trip && typeof preview.trip === 'object'
      ? (preview.trip as Record<string, unknown>)
      : null;
  const previewStops = Array.isArray(preview.stops)
    ? (preview.stops as Array<Record<string, unknown>>)
    : preview.stop
      ? [preview.stop as Record<string, unknown>]
      : [];
  const previewActivities = Array.isArray(preview.activities)
    ? (preview.activities as Array<Record<string, unknown>>)
    : Array.isArray(preview.items)
      ? (preview.items as Array<Record<string, unknown>>)
      : preview.activity && typeof preview.activity === 'object'
        ? [
            {
              dayNumber: preview.dayNumber,
              date: preview.date,
              destination: preview.destination,
              ...(preview.activity as Record<string, unknown>),
            },
          ]
        : [];
  const previewRecipients = Array.isArray(preview.eligibleRecipients)
    ? (preview.eligibleRecipients as Array<Record<string, unknown>>)
    : [];
  const previewExpense =
    preview.expense && typeof preview.expense === 'object'
      ? (preview.expense as Record<string, unknown>)
      : null;
  const previewExpenseSplits = Array.isArray(previewExpense?.splits)
    ? (previewExpense.splits as Array<Record<string, unknown>>)
    : [];

  return (
    <main className="mx-auto max-w-xl px-4 py-10 space-y-6">
      <Card variant="outlined" padding="lg" className="space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <Badge variant="info" size="sm" label="Wakeru MCP Action Confirmation" />
            <h1
              id={headingId}
              className="text-2xl font-bold tracking-tight"
              style={{ color: 'var(--token-semantic-colors-text-primary)' }}
            >
              {title}
            </h1>
            <Typography variant="caption" color="textSecondary">
              Signed in as{' '}
              <span className="font-semibold">
                {user?.displayName || user?.email || 'Wakeru User'}
              </span>
            </Typography>
          </div>
          <span
            className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl"
            style={{
              backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
              color: 'var(--token-semantic-colors-interaction-primary-default)',
            }}
            aria-hidden="true"
          >
            <AppIcon name="check-circle" size={20} />
          </span>
        </div>

        <div id={statusId} role="status" aria-live="polite">
          {errorMsg ? (
            <div
              className="rounded-xl border px-3.5 py-2.5 text-sm font-medium"
              style={{
                borderColor: 'var(--token-semantic-colors-feedback-danger-border)',
                backgroundColor:
                  'var(--token-semantic-colors-feedback-danger-background)',
                color: 'var(--token-semantic-colors-feedback-danger-text)',
              }}
            >
              {errorMsg}
            </div>
          ) : null}
        </div>

        {approvalQuery.isLoading ? (
          <div className="space-y-3">
            <Skeleton height={80} />
            <Skeleton height={120} />
          </div>
        ) : record ? (
          <form
            method="POST"
            aria-labelledby={headingId}
            onSubmit={(e) => {
              e.preventDefault();
              void handleDecision('approve');
            }}
            className="space-y-4"
          >
            <div
              className="rounded-xl border p-3.5 space-y-1.5 text-xs"
              style={{
                borderColor: 'var(--token-semantic-colors-border-default)',
                backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                color: 'var(--token-semantic-colors-text-secondary)',
              }}
            >
              <p>
                <strong style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                  AI Client:
                </strong>{' '}
                {record.connectionNickname ? `${record.connectionNickname} · ${record.clientName}` : record.clientName}
              </p>
              <p>
                <strong style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                  Status:
                </strong>{' '}
                {record.expired && record.status === 'pending' ? 'expired' : record.status}
              </p>
              <p>
                <strong style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                  Expires:
                </strong>{' '}
                {new Date(record.expiresAt).toLocaleString()}
              </p>
            </div>

            {['add_trip_booking', 'bulk_add_trip_bookings', 'update_trip_booking', 'link_booking_to_trip', 'update_trip', 'update_stop', 'update_itinerary_activity', 'reorder_stops', 'move_itinerary_activity'].includes(record.action) && Array.isArray(preview.changes) && (
              <section className="space-y-3 rounded-xl border p-4 text-sm [overflow-wrap:anywhere]">
                <h3 className="font-semibold">Trip {String(preview.tripId)} · Version {String(preview.expectedVersion)}</h3>
                {record.action === 'update_stop' && <p>Stop {String(preview.stopId)} · Rates in {String(preview.baseCurrency)}</p>}
                {['update_itinerary_activity', 'move_itinerary_activity'].includes(record.action) && <p>Day ID {String(preview.dayId)} · Activity ID {String(preview.activityId)}</p>}
                {preview.changes.map(change => (
                  <div key={String(change.field)} className="whitespace-pre-wrap">
                    <strong className="capitalize">{String(change.field)}</strong>
                    <p>Before · {String(change.before || '(empty)')}</p>
                    <p>After · {String(change.after || '(empty)')}</p>
                  </div>
                ))}
              </section>
            )}
            {previewTrip ? (
              <div className="space-y-2">
                <Typography variant="caption" weight="bold" color="textPrimary">
                  Trip Details
                </Typography>
                <div
                  className="rounded-xl border px-3.5 py-2.5 text-xs space-y-1"
                  style={{
                    borderColor: 'var(--token-semantic-colors-border-default)',
                    backgroundColor: 'var(--token-semantic-colors-surface-raised)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <strong className="text-sm">{String(previewTrip.title || 'Trip')}</strong>
                    <span className="font-mono">
                      {String(previewTrip.baseCurrency || 'INR')}
                      {previewTrip.totalBudget !== undefined && previewTrip.totalBudget !== null
                        ? ` · Budget ${String(previewTrip.totalBudget)}`
                        : ''}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 opacity-80">
                    {previewTrip.startDate || previewTrip.endDate ? (
                      <span>
                        Dates: {previewTrip.startDate ? String(previewTrip.startDate).slice(0, 10) : '—'} to{' '}
                        {previewTrip.endDate ? String(previewTrip.endDate).slice(0, 10) : '—'}
                      </span>
                    ) : null}
                    {previewTrip.defaultSplitMethod ? (
                      <span>Default split: {String(previewTrip.defaultSplitMethod)}</span>
                    ) : null}
                  </div>
                  {previewTrip.description ? (
                    <p className="opacity-80">{String(previewTrip.description)}</p>
                  ) : null}
                </div>
              </div>
            ) : null}

            {previewStops.length > 0 ? (
              <div className="space-y-2">
                <Typography variant="caption" weight="bold" color="textPrimary">
                  Destination Stops
                </Typography>
                <ul className="space-y-2">
                  {previewStops.map((stop, idx) => (
                    <li
                      key={`${String(stop.name)}-${idx}`}
                      className="rounded-xl border px-3 py-2 text-xs"
                      style={{
                        borderColor: 'var(--token-semantic-colors-border-default)',
                        backgroundColor: 'var(--token-semantic-colors-surface-raised)',
                      }}
                    >
                      <strong>
                        {stop.emoji ? `${String(stop.emoji)} ` : ''}
                        {String(stop.name || 'Stop')}
                      </strong>{' '}
                      — {String(stop.countryName || stop.country || 'Unspecified')}{' '}
                      {stop.country ? <code>({String(stop.country)})</code> : null} ·{' '}
                      {String(stop.currency || 'INR')}
                      {stop.currentExchangeRate !== undefined && stop.currentExchangeRate !== null
                        ? ` (FX ${String(stop.currentExchangeRate)})`
                        : ''}
                      {stop.budget !== undefined && stop.budget !== null
                        ? ` · Budget ${String(stop.budget)}`
                        : ''}
                      {stop.startDate || stop.endDate ? (
                        <span className="block opacity-80">
                          Dates: {stop.startDate ? String(stop.startDate).slice(0, 10) : '—'} to{' '}
                          {stop.endDate ? String(stop.endDate).slice(0, 10) : '—'}
                        </span>
                      ) : null}
                      {stop.location && typeof stop.location === 'object' ? (
                        <span className="block opacity-80">
                          Location:{' '}
                          {String(
                            (stop.location as Record<string, unknown>).formattedAddress ||
                              (stop.location as Record<string, unknown>).address ||
                              (stop.location as Record<string, unknown>).name ||
                              ((stop.location as Record<string, unknown>).lat !== undefined &&
                              (stop.location as Record<string, unknown>).lng !== undefined
                                ? `${String((stop.location as Record<string, unknown>).lat)}, ${String((stop.location as Record<string, unknown>).lng)}`
                                : JSON.stringify(stop.location)),
                          )}
                        </span>
                      ) : null}
                      {stop.notes ? (
                        <span className="block opacity-80">Notes: {String(stop.notes)}</span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {previewActivities.length > 0 ? (
              <div className="space-y-2">
                <Typography variant="caption" weight="bold" color="textPrimary">
                  Itinerary Activities ({previewActivities.length})
                </Typography>
                <ul className="space-y-1.5">
                  {previewActivities.map((item, idx) => {
                    const nested =
                      item.activity && typeof item.activity === 'object'
                        ? (item.activity as Record<string, unknown>)
                        : item;
                    const titleText = String(nested.activity || item.title || 'Activity');
                    return (
                      <li
                        key={`${titleText}-${idx}`}
                        className="rounded-xl border px-3 py-2 text-xs"
                        style={{
                          borderColor: 'var(--token-semantic-colors-border-default)',
                          backgroundColor: 'var(--token-semantic-colors-surface-raised)',
                        }}
                      >
                        <strong>{titleText}</strong>
                        {nested.category ? ` · ${String(nested.category)}` : ''}
                        {item.dayNumber ? ` · Day ${String(item.dayNumber)}` : ''}
                        {item.date ? ` (${String(item.date).slice(0, 10)})` : ''}
                        {nested.time ? ` · ${String(nested.time)}` : ''}
                        {item.destination ? ` · ${String(item.destination)}` : ''}
                        {nested.location ? (
                          <span className="block opacity-80">Location: {String(nested.location)}</span>
                        ) : null}
                        {nested.notes ? (
                          <span className="block opacity-80">Notes: {String(nested.notes)}</span>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}

            {previewExpense ? (
              <div className="space-y-2">
                <Typography variant="caption" weight="bold" color="textPrimary">
                  Shared Expense Breakdown
                </Typography>
                <div
                  className="rounded-xl border px-3.5 py-3 text-xs space-y-2"
                  style={{
                    borderColor: 'var(--token-semantic-colors-border-default)',
                    backgroundColor: 'var(--token-semantic-colors-surface-raised)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <strong className="text-sm">{String(previewExpense.title || 'Expense')}</strong>
                    <span className="font-semibold">
                      {String(previewExpense.localCurrency || '')} {String(previewExpense.amountLocal ?? '')}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 opacity-80">
                    <span>Paid by {String(previewExpense.paidByName || previewExpense.paidBy || '')}</span>
                    {preview.stopName ? <span>Stop: {String(preview.stopName)}</span> : null}
                    <span>Split: {String(previewExpense.splitMethod || 'equal')}</span>
                    {previewExpense.category ? <span>Category: {String(previewExpense.category)}</span> : null}
                    {previewExpense.amountBase !== undefined && previewExpense.baseCurrency ? (
                      <span>
                        Base: {String(previewExpense.baseCurrency)} {String(previewExpense.amountBase)}
                      </span>
                    ) : null}
                    {previewExpense.date ? (
                      <span>Date: {String(previewExpense.date).slice(0, 10)}</span>
                    ) : null}
                  </div>
                  {previewExpense.notes ? (
                    <p className="opacity-80">Notes: {String(previewExpense.notes)}</p>
                  ) : null}
                  {previewExpenseSplits.length > 0 ? (
                    <ul className="space-y-1 border-t pt-2" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
                      {previewExpenseSplits.map((split, idx) => (
                        <li key={`${String(split.userId)}-${idx}`} className="flex items-center justify-between">
                          <span>{String(split.displayName || split.userId)}</span>
                          <span className="font-mono">
                            {String(previewExpense.localCurrency || '')} {String(split.amountLocal ?? '')}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </div>
            ) : null}

            {previewRecipients.length > 0 ? (
              <div className="space-y-2">
                <Typography variant="caption" weight="bold" color="textPrimary">
                  Member-Only Invitation Recipients
                </Typography>
                <ul className="space-y-1.5">
                  {previewRecipients.map((r, idx) => (
                    <li
                      key={`${String(r.canonicalTarget)}-${idx}`}
                      className="rounded-xl border px-3 py-2 text-xs"
                      style={{
                        borderColor: 'var(--token-semantic-colors-border-default)',
                        backgroundColor: 'var(--token-semantic-colors-surface-raised)',
                      }}
                    >
                      {String(r.displayLabel || r.canonicalTarget)} · Role: <code>member</code>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Typography variant="caption" weight="bold" color="textPrimary">
                Exact Action Preview
              </Typography>
              <pre
                className="max-h-64 overflow-auto rounded-xl border p-3 text-xs font-mono"
                style={{
                  borderColor: 'var(--token-semantic-colors-border-default)',
                  backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                  color: 'var(--token-semantic-colors-text-primary)',
                }}
              >
                {JSON.stringify(preview, null, 2)}
              </pre>
            </div>

            {record.status === 'pending' && !record.expired ? (
              <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  disabled={submitting !== null}
                  onClick={() => void handleDecision('deny')}
                >
                  {submitting === 'deny' ? 'Denying...' : 'Deny'}
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  loading={submitting === 'approve'}
                  disabled={submitting !== null}
                >
                  Approve action
                </Button>
              </div>
            ) : (
              <p
                className="rounded-xl border px-3.5 py-2.5 text-sm font-medium"
                style={{
                  borderColor: 'var(--token-semantic-colors-border-default)',
                  backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                  color: 'var(--token-semantic-colors-text-primary)',
                }}
              >
                {record.status === 'approved'
                  ? 'Approved! Return to your AI assistant to complete execution.'
                  : record.status === 'executed'
                    ? 'This approved action has already been executed safely.'
                    : record.status === 'partial_failed'
                      ? 'This action partially completed and needs recovery inspection. Check the saved trip before retrying.'
                      : record.status === 'cancelled'
                        ? 'This approval was cancelled because its OAuth grant was revoked.'
                        : 'This approval request is no longer pending.'}
              </p>
            )}
          </form>
        ) : null}
      </Card>
    </main>
  );
}
