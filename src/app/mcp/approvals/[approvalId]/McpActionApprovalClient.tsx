'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { apiClient, type ApiResponse } from '@/api/client';
import { useAuth } from '@/features/auth/AuthContext';
import { useRegionStore } from '@/stores/region.store';
import { getActiveQueryScope, type QueryScope } from '@/lib/queryScope';
import { exactMcpApproval, isMcpPending, sameMcpApprovalReview, confirmsMcpDecision, mcpApprovalStatusText, type ApprovalRecord } from '@/lib/mcpApprovalReview';
import { showToast } from '@/stores/toast.store';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { Skeleton } from '@/design-system/components/Feedback';
import { Typography } from '@/design-system/components/Typography';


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
  const router=useRouter();
  const {user,isAuthenticated,isInitialized}=useAuth();
  const region=useRegionStore(state=>state.regionCode);
  const scope=getActiveQueryScope();
  useEffect(()=>{
    if(isInitialized&&!isAuthenticated)
      router.replace(`/login?next=${encodeURIComponent(`/mcp/approvals/${approvalId}`)}`);
  },[isInitialized,isAuthenticated,router,approvalId]);
  if(!isInitialized||!isAuthenticated||!user?._id||scope.userId!==user._id||scope.region!==region)
    return <main className="mx-auto max-w-xl px-4 py-12 space-y-4"><Skeleton height={48}/><Skeleton height={240}/></main>;
  return <ScopedMcpApproval key={JSON.stringify([scope.userId,scope.region,approvalId])} approvalId={approvalId} scope={scope}/>;
}
function ScopedMcpApproval({approvalId,scope}:{approvalId:string;scope:QueryScope}){
  const {user}=useAuth();
  const headingId=useId(),statusId=useId();
  const [submitting,setSubmitting]=useState<'approve'|'deny'|null>(null);
  const [actionError,setActionError]=useState<string|null>(null);
  const [decisionAttempted,setDecisionAttempted]=useState(false);
  const decisionLock=useRef(false),mounted=useRef(false);
  useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false;};},[]);
  const scopeCurrent=()=>{
    const active=getActiveQueryScope();
    return mounted.current&&active.userId===scope.userId&&active.region===scope.region;
  };
  const approvalQuery=useQuery({
    queryKey:['mcp','approval',scope.userId,scope.region,approvalId],
    enabled:Boolean(approvalId),
    retry:false,
    refetchOnWindowFocus:true,
    refetchInterval:query=>['approved','executing'].includes(query.state.data?.status||'')?5000:false,
    refetchIntervalInBackground:false,
    queryFn:async()=>{
      const res=await apiClient.get<ApiResponse<ApprovalRecord>>(`/mcp/approvals/${encodeURIComponent(approvalId)}`,{skipRetry:true});
      const value=exactMcpApproval(res.data,approvalId);
      if(!value||!scopeCurrent())throw new Error('Approval unavailable');
      return value;
    },
  });
  // A previously authorized preview must not survive denial, a failed refresh,
  // changed route/account, or a query currently checking authorization.
  const record=approvalQuery.isSuccess&&!approvalQuery.isFetching?approvalQuery.data:null;
  const queryError=approvalQuery.isError?'Could not verify this approval for the current account. Refresh status to try again.':null;
  const errorMsg=queryError||actionError;
  const canDecide=isMcpPending(record)&&!submitting&&!decisionAttempted;
  const handleDecision=async(decision:'approve'|'deny')=>{
    if(!canDecide||!isMcpPending(record)||!scopeCurrent()||decisionLock.current)return;
    decisionLock.current=true;setSubmitting(decision);setActionError(null);
    let attempted=false;
    try{
      const refreshed=await approvalQuery.refetch();
      if(!scopeCurrent())return;
      const current=refreshed.isSuccess?refreshed.data:null;
      if(!isMcpPending(current)||!sameMcpApprovalReview(record,current)){
        setActionError('Approval details or status changed. Review the current request; no decision was submitted.');
        return;
      }
      attempted=true;setDecisionAttempted(true);
      const response=await apiClient.post<ApiResponse<{id:string;status:string}>>(
        `/mcp/approvals/${encodeURIComponent(approvalId)}/decision`,{decision},{skipRetry:true});
      if(!scopeCurrent())return;
      if(!confirmsMcpDecision(response.data,approvalId,decision))throw Error('Unconfirmed decision');
      await approvalQuery.refetch();
      if(!scopeCurrent())return;
      showToast.success(decision==='approve'?'Action Approved':'Action Denied',decision==='approve'?'The decision was recorded. Execution must still be verified.':'The decision was recorded.');
    }catch{
      if(!scopeCurrent())return;
      setActionError(attempted?'Decision outcome not confirmed. Refresh status and inspect the saved trip; do not resubmit this approval.':'Could not refresh the approval. No decision was submitted.');
      if(attempted)await approvalQuery.refetch();
    }finally{
      decisionLock.current=false;if(scopeCurrent())setSubmitting(null);
    }
  };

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

        <Button type="button" size="sm" variant="outline" disabled={approvalQuery.isFetching||submitting!==null} onClick={()=>void approvalQuery.refetch()}>Refresh approval status</Button>

        {approvalQuery.isFetching ? (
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
                {record.status === 'pending' && !isMcpPending(record) ? 'expired' : record.status}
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

            {canDecide ? (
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
                {decisionAttempted&&isMcpPending(record)
                  ? 'Decision already attempted. Refresh status; do not resubmit while the outcome is unconfirmed.'
                  : mcpApprovalStatusText(record)}
              </p>
            )}
          </form>
        ) : null}
      </Card>
    </main>
  );
}
