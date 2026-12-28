'use client';

import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/features/auth/AuthContext';
import { currentCollaborationScope } from '@/hooks/useInvitations';
import apiClient from '@/api/client';
import { Button } from '@/design-system/components/Button';
import { GlassCard } from '@/design-system/components/GlassCard';
import { Typography } from '@/design-system/components/Typography';
import { canDisplayExpenseAudit, downloadExpenseAuditText, expenseAuditObservation, pageExpenseAudit, previewExpenseAudit, readExpenseAudit, releaseReviewedExpenseAudit, sameExpenseAuditScope, type AuditScope, type ExpenseAudit } from '@/lib/expenseAuditHistory';
import { useRegionStore } from '@/stores/region.store';

type Props = { expenseId: string; tripId: string };

export function ExpenseAuditHistoryPanel({ expenseId, tripId }: Props) {
  const { user, isInitialized, isAuthenticated } = useAuth();
  // Subscribe to region changes as well as authentication context.
  useRegionStore(state => state.regionCode);
  const scope = currentCollaborationScope();
  if (!isInitialized || !isAuthenticated || !user || scope.userId === 'anon' || !expenseId) return null;
  const viewerIds = [user._id, user.id, user.firebaseUid].filter((v): v is string => Boolean(v));
  if (!viewerIds.includes(scope.userId)) return null;
  return <ScopedPanel key={JSON.stringify([scope, expenseId, tripId])} scope={scope} expenseId={expenseId} tripId={tripId} viewers={viewerIds} />;
}

function ScopedPanel(props: Props & { scope: AuditScope; viewers: string[] }) {
  const [opened, setOpened] = useState(false);
  return (
    <GlassCard variant="medium" padding="md" className="space-y-3">
      <Typography variant="h3" weight="bold" color="textPrimary">Expense edit history</Typography>
      <Typography variant="bodySm" color="textSecondary">Review recorded edits. Sensitive notes, tags and locations are hidden.</Typography>
      <Button variant="outline" size="sm" onClick={() => setOpened(value => !value)}>
        {opened ? 'Close history' : 'View history'}
      </Button>
      {opened && <FreshHistory {...props} />}
    </GlassCard>
  );
}

function FreshHistory({ scope, viewers, expenseId, tripId }: Props & { scope: AuditScope; viewers: string[] }) {
  const [requestedPage, setPage] = useState(1);
  const [previewAudit, setPreviewAudit] = useState<ExpenseAudit | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportMessage, setExportMessage] = useState('');
  const mounted = useRef(true);
  const busy = useRef(false);
  const review = useRef<{ audit: ExpenseAudit; page: number } | null>(null);
  const queryClient = useQueryClient();
  const queryKey = ['expenses', 'audit-history', expenseId, tripId, scope] as const;
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; review.current = null; };
  }, []);
  const query = useQuery({
    queryKey,
    queryFn: async ({ signal }) => {
      if (!sameExpenseAuditScope(scope, currentCollaborationScope())) throw new Error('Scope changed');
      const response = await apiClient.get(`/expenses/${encodeURIComponent(expenseId)}`, {
        signal, cache: 'no-store', skipRetry: true, headers: { 'Cache-Control': 'no-store' },
      });
      if (signal.aborted || !sameExpenseAuditScope(scope, currentCollaborationScope())) throw new Error('Scope changed');
      return readExpenseAudit(response, expenseId, tripId, viewers);
    },
    staleTime: 0, gcTime: 0, refetchOnMount: 'always', refetchOnWindowFocus: true,
    refetchOnReconnect: true, retry: false, networkMode: 'always', structuralSharing: false,
  });
  if (!sameExpenseAuditScope(scope, currentCollaborationScope())) return null;
  if (query.isPending || query.isFetching) return <p role="status">Checking current access and history…</p>;
  if (!canDisplayExpenseAudit(scope, currentCollaborationScope(), query) || !query.data) {
    return (
      <div role="alert" className="space-y-2">
        <Typography variant="bodySm" color="textSecondary">History unavailable. Check your connection and access, then retry.</Typography>
        <Button variant="outline" size="sm" onClick={() => void query.refetch()}>Retry history</Button>
      </div>
    );
  }
  const audit = query.data;
  const page = pageExpenseAudit(audit, requestedPage);
  const changePage = (next: number) => {
    review.current = null; setPage(next); setPreviewAudit(null); setExportMessage('');
  };
  const togglePreview = () => {
    if (previewAudit === audit) {
      review.current = null; setPreviewAudit(null);
    } else {
      review.current = { audit, page: page.page }; setPreviewAudit(audit);
    }
    setExportMessage('');
  };
  const exportPage = async () => {
    const captured = review.current;
    if (busy.current || !captured || captured.audit !== audit || captured.page !== page.page || previewAudit !== audit) return;
    busy.current = true;
    setExporting(true); setExportMessage('');
    try {
      const result = await releaseReviewedExpenseAudit({
        scope, reviewed: captured.audit, page: captured.page,
        currentScope: currentCollaborationScope,
        currentObservation: () => expenseAuditObservation(queryClient.getQueryState<ExpenseAudit>(queryKey)),
        isReviewCurrent: () => mounted.current && review.current === captured && document.visibilityState === 'visible',
        reauthorize: async () => query.refetch(),
        releaseLocal: downloadExpenseAuditText,
      });
      if (mounted.current && sameExpenseAuditScope(scope, currentCollaborationScope())) {
        setExportMessage(result === 'exported' ? 'Redacted current-page download requested.' :
          result === 'failed' ? 'Download unavailable. Reopen and review before retrying.' :
          'Access or history may have changed. Review the refreshed page before exporting.');
      }
    } finally {
      busy.current = false;
      if (mounted.current) { setExporting(false); review.current = null; setPreviewAudit(null); }
    }
  };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Typography variant="bodySm" color="textSecondary">Returned edit events: {page.total}</Typography>
        <Button variant="outline" size="sm" onClick={() => void query.refetch()}>Refresh history</Button>
      </div>
      {audit.omitted && <p role="status">Some returned records could not be verified and are excluded.</p>}
      {!page.total && <p>{audit.omitted ? 'No verifiable edit events returned.' : 'No recorded edits returned.'}</p>}
      {page.events.map((event, index) => (
        <div key={`${event.timestamp}-${index}`} className="rounded-lg border p-3 space-y-2">
          <Typography variant="bodySm" weight="bold" color="textPrimary">{event.actor}</Typography>
          <Typography variant="caption" color="textSecondary"><time dateTime={event.timestamp}>{event.timestamp} (UTC)</time></Typography>
          {event.changes.map((change, changeIndex) => (
            <div key={`${change.field}-${changeIndex}`} className="space-y-1">
              <Typography variant="bodySm" weight="bold" color="textPrimary">{change.label}</Typography>
              <div className="grid gap-1 sm:grid-cols-2">
                <div className="whitespace-pre-wrap break-all"><Typography variant="caption" color="textSecondary">Before</Typography><p>{change.before.display}</p></div>
                <div className="whitespace-pre-wrap break-all"><Typography variant="caption" color="textSecondary">After</Typography><p>{change.after.display}</p></div>
              </div>
            </div>
          ))}
        </div>
      ))}
      {page.pages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button variant="outline" size="sm" disabled={page.page === 1} onClick={() => changePage(page.page - 1)}>Previous page</Button>
          <Typography variant="caption" color="textSecondary">Page {page.page} of {page.pages}</Typography>
          <Button variant="outline" size="sm" disabled={page.page === page.pages} onClick={() => changePage(page.page + 1)}>Next page</Button>
        </div>
      )}
      {exportMessage && <p role="status">{exportMessage}</p>}
      {page.total > 0 && (
        <div className="space-y-2">
          <Button variant="outline" size="sm" disabled={exporting} onClick={togglePreview}>
            {previewAudit === audit ? 'Close export preview' : 'Preview redacted export (current page)'}
          </Button>
          {previewAudit === audit && (
            <div className="space-y-2">
              <Typography variant="caption" color="textSecondary">Preview only until you choose Download. The local file contains this page only; titles, participant IDs and sensitive values are omitted. Keep the exported history private.</Typography>
              <pre className="whitespace-pre-wrap break-all rounded-lg border p-3 text-sm">{previewExpenseAudit(audit, page.page)}</pre>
              <Button variant="outline" size="sm" disabled={exporting} onClick={() => void exportPage()}>Download reviewed page (.txt)</Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
