'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/features/auth/AuthContext';
import { useInfiniteTripExpenses } from '@/hooks/useExpenses';
import {
  useCalculateSettlement,
  useConfirmTransaction,
  useDisputePayment,
  useExportSettlement,
  useInitiatePayment,
  useRejectPayment,
  useRemindPayer,
  useRetryPayment,
  useRevertPayment,
  useSettleAll,
  useSettleSelected,
  useSettleSingle,
  useSettlement,
  useSettlementHistory,
  useSettlementSummary,
} from '@/hooks/useSettlements';
import { useTrip } from '@/hooks/useTrips';
import { formatCurrency, formatDate, getInitials } from '@/lib/formatters';
import { showConfirmDialog } from '@/stores/dialog.store';
import { showToast } from '@/stores/toast.store';
import type { IExpense } from '@/types/expense.types';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { EmptyState, RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
import { GlassCard } from '@/design-system/components/GlassCard';
import { Input } from '@/design-system/components/Input';
import { Modal } from '@/design-system/components/Modal';
import { Typography } from '@/design-system/components/Typography';

interface ParticipantRef {
  _id?: string;
  id?: string;
  userId?: string;
  firebaseUid?: string;
  displayName?: string;
}

interface TripSettlementTx {
  _id: string;
  from: string | ParticipantRef;
  to: string | ParticipantRef;
  fromName?: string;
  toName?: string;
  amountBase: number;
  status?: string;
  paymentMethod?: string;
  claimId?: string;
  settledExpenseIds?: string[];
  initiatedAt?: string;
  confirmedAt?: string;
}

interface HistoryRecord {
  _id?: string;
  action?: string;
  actorUid?: string;
  transactionId?: string;
  amount?: number;
  amountBase?: number;
  fromName?: string;
  toName?: string;
  timestamp?: string;
  createdAt?: string;
  notes?: string;
  metadata?: {
    notes?: string;
    reason?: string;
    toName?: string;
    rejectedBy?: string;
    previousStatus?: string;
  };
}

function getParticipantId(p: string | ParticipantRef | undefined): string {
  if (!p) return '';
  if (typeof p === 'string') return p.trim();
  return String(p.firebaseUid || p.userId || p._id || p.id || '').trim();
}

export function TripSettlementClient({ tripId }: { tripId: string }) {
  const router = useRouter();
  const { user } = useAuth();

  const [showHistory, setShowHistory] = useState(false);
  const [expandedTxnId, setExpandedTxnId] = useState<string | null>(null);
  const [upiModalLink, setUpiModalLink] = useState<string | null>(null);
  const [rejectTxnId, setRejectTxnId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [disputeTxnId, setDisputeTxnId] = useState<string | null>(null);
  const [disputeReason, setDisputeReason] = useState('');
  const [selectedTxnIds, setSelectedTxnIds] = useState<string[]>([]);
  const [claimModalTxn, setClaimModalTxn] = useState<TripSettlementTx | null>(null);
  const [claimMethod, setClaimMethod] = useState<'cash' | 'bank_transfer' | 'upi' | 'other'>('cash');
  const [claimNote, setClaimNote] = useState('');

  const { data: trip } = useTrip(tripId);
  const {
    data: settlementData,
    isLoading,
    isError,
    refetch: refetchSettlement,
  } = useSettlement(tripId, { refetchInterval: 8_000 });
  const { data: settlementSummary, refetch: refetchSummary } =
    useSettlementSummary(tripId, { refetchInterval: 8_000 });
  const { data: expensesData, refetch: refetchExpenses } = useInfiniteTripExpenses(tripId);
  const { data: historyRaw, isLoading: historyLoading } = useSettlementHistory(tripId);

  const { mutate: calculateSettlement, isPending: isCalculating } = useCalculateSettlement();
  const { mutate: initiatePayment, isPending: isInitiating } = useInitiatePayment();
  const { mutate: retryPayment, isPending: isRetrying } = useRetryPayment();
  const { mutate: settleSingle, isPending: isSettlingSingle } = useSettleSingle();
  const { mutate: confirmTransaction, isPending: isConfirming } = useConfirmTransaction();
  const { mutate: rejectPayment, isPending: isRejecting } = useRejectPayment();
  const { mutate: disputePayment, isPending: isDisputing } = useDisputePayment();
  const { mutate: revertPayment, isPending: isReverting } = useRevertPayment();
  const { mutate: remindPayer, isPending: isReminding } = useRemindPayer();
  const { mutate: settleAll, isPending: isSettlingAll } = useSettleAll();
  const { mutate: settleSelected, isPending: isSettlingSelected } =
    useSettleSelected();
  const { mutateAsync: exportSettlement, isPending: isExporting } =
    useExportSettlement();

  const currentUids = useMemo(
    () =>
      new Set(
        [user?.firebaseUid, user?._id]
          .filter(Boolean)
          .map((id) => String(id).trim()),
      ),
    [user],
  );
  const currentNameLower = (user?.displayName || '').trim().toLowerCase();

  const settlementRecord = (settlementData as
    | {
        settlement?: {
          transactions?: TripSettlementTx[];
          baseCurrency?: string;
          totalTransactions?: number;
          pendingCount?: number;
          initiatedCount?: number;
          confirmedCount?: number;
          disputedCount?: number;
          isFullySettled?: boolean;
        };
      }
    | undefined)?.settlement;
  const transactions = useMemo(
    () => settlementRecord?.transactions ?? [],
    [settlementRecord],
  );
  const baseCurrency = settlementRecord?.baseCurrency || trip?.baseCurrency || 'INR';

  // Derive single-snapshot status counters directly from transactions so summary, cards, and headers always agree (WAK-02)
  const snapshotCounts = useMemo(() => {
    const total = transactions.length;
    const confirmed = transactions.filter((t) => (t.status || '').toLowerCase() === 'confirmed').length;
    const initiated = transactions.filter((t) => (t.status || '').toLowerCase() === 'initiated').length;
    const disputed = transactions.filter((t) => (t.status || '').toLowerCase() === 'disputed').length;
    const pending = transactions.filter((t) => (t.status || 'pending').toLowerCase() === 'pending').length;
    const isFullySettled = total > 0 && confirmed === total;
    return { total, confirmed, initiated, disputed, pending, isFullySettled };
  }, [transactions]);

  const allExpenses = useMemo<IExpense[]>(
    () => expensesData?.pages.flatMap((p) => p?.expenses ?? p?.items ?? []) ?? [],
    [expensesData],
  );

  const historyItems = useMemo<HistoryRecord[]>(() => {
    if (Array.isArray(historyRaw)) return historyRaw as HistoryRecord[];
    const wrapped = historyRaw as { history?: HistoryRecord[]; data?: HistoryRecord[] } | undefined;
    if (Array.isArray(wrapped?.history)) return wrapped.history;
    if (Array.isArray(wrapped?.data)) return wrapped.data;
    return [];
  }, [historyRaw]);

  const isFromMe = (tx: TripSettlementTx) => {
    const id = getParticipantId(tx.from);
    if (id && currentUids.has(id)) return true;
    return Boolean(
      tx.fromName &&
        currentNameLower &&
        tx.fromName.trim().toLowerCase() === currentNameLower,
    );
  };

  const isToMe = (tx: TripSettlementTx) => {
    const id = getParticipantId(tx.to);
    if (id && currentUids.has(id)) return true;
    return Boolean(
      tx.toName &&
        currentNameLower &&
        tx.toName.trim().toLowerCase() === currentNameLower,
    );
  };

  const youPay = transactions.filter((t) => isFromMe(t));
  const youReceive = transactions.filter((t) => isToMe(t));
  const otherTransfers = transactions.filter((t) => !isFromMe(t) && !isToMe(t));

  const activeYouPay = youPay.filter((t) => (t.status || 'pending').toLowerCase() !== 'confirmed');
  const activeYouReceive = youReceive.filter((t) => (t.status || 'pending').toLowerCase() !== 'confirmed');
  const activeOtherTransfers = otherTransfers.filter((t) => (t.status || 'pending').toLowerCase() !== 'confirmed');
  const confirmedTransfers = transactions.filter((t) => (t.status || '').toLowerCase() === 'confirmed');

  const totalYouPay = activeYouPay
    .reduce((sum, t) => sum + (t.amountBase || 0), 0);
  const totalYouReceive = activeYouReceive
    .reduce((sum, t) => sum + (t.amountBase || 0), 0);
  const netBalance = totalYouReceive - totalYouPay;

  const isTripAdmin = useMemo(() => {
    if (!trip || !currentUids.size) return false;
    const member = trip.members?.find((m) => currentUids.has(m.userId));
    return member?.role === 'admin' || currentUids.has(String(trip.createdBy || ''));
  }, [trip, currentUids]);

  const refreshAll = () => {
    void refetchSettlement();
    void refetchSummary();
    void refetchExpenses();
  };

  const handleCalculate = () => {
    calculateSettlement(tripId, {
      onSuccess: () => {
        showToast.success('Recalculated', 'Optimal settlement transfers refreshed.');
        refreshAll();
      },
      onError: (err: unknown) => {
        showToast.error(
          'Settlement Notice',
          err instanceof Error ? err.message : 'Could not recalculate settlement.',
        );
      },
    });
  };

  const handlePayNow = (txnId: string) => {
    initiatePayment(
      { tripId, transactionId: txnId },
      {
        onSuccess: (res) => {
          refreshAll();
          const upiLink = (res as { upiDeepLink?: string } | undefined)?.upiDeepLink;
          if (upiLink) {
            setUpiModalLink(upiLink);
          }
        },
        onError: (err: unknown) => {
          const msg = err instanceof Error ? err.message : 'Unable to initiate UPI transfer.';
          if (msg.toLowerCase().includes('upi')) {
            showConfirmDialog({
              title: 'UPI Not Configured',
              message: `${msg} You can pay via Cash or Bank and mark this transfer sent instead.`,
              confirmLabel: 'Mark Paid via Cash/Bank',
              onConfirm: () => {
                settleSingle(
                  { tripId, transactionId: txnId },
                  { onSuccess: refreshAll },
                );
              },
            });
          } else {
            showToast.error('Payment Notice', msg);
          }
        },
      },
    );
  };

  const handleConfirm = (txnId: string) => {
    confirmTransaction(
      { tripId, transactionId: txnId },
      { onSuccess: refreshAll },
    );
  };

  const handleMarkSent = (tx: TripSettlementTx) => {
    setClaimMethod('cash');
    setClaimNote('');
    setClaimModalTxn(tx);
  };

  const handleConfirmSendClaim = () => {
    if (!claimModalTxn) return;
    settleSingle(
      {
        tripId,
        transactionId: claimModalTxn._id,
        paymentMethod: claimMethod,
        notes: claimNote.trim() || undefined,
      },
      {
        onSuccess: () => {
          setClaimModalTxn(null);
          setClaimNote('');
          refreshAll();
        },
      },
    );
  };

  const handleRevert = (txnId: string) => {
    showConfirmDialog({
      title: 'Undo Payment Claim?',
      message:
        'This withdraws your unconfirmed payment claim and resets the transfer back to pending.',
      confirmLabel: 'Withdraw Claim',
      destructive: true,
      onConfirm: () => {
        revertPayment(
          { tripId, transactionId: txnId },
          { onSuccess: refreshAll },
        );
      },
    });
  };

  const handleExecuteReject = () => {
    if (!rejectTxnId) return;
    rejectPayment(
      {
        tripId,
        transactionId: rejectTxnId,
        reason: rejectReason.trim() || 'Payment not verified in bank account',
      },
      {
        onSuccess: () => {
          setRejectTxnId(null);
          setRejectReason('');
          refreshAll();
        },
      },
    );
  };

  const handleSettleAll = () => {
    showConfirmDialog({
      title: 'Settle All Pending Transfers?',
      message: 'This will mark every pending transfer you owe as sent for recipient confirmation.',
      confirmLabel: 'Mark All Sent',
      onConfirm: () => {
        settleAll({ tripId }, { onSuccess: refreshAll });
      },
    });
  };

  const groupStandings = useMemo(() => {
    const netByName = new Map<string, number>();
    transactions.forEach((tx) => {
      const fromName = tx.fromName || 'Member';
      const toName = tx.toName || 'Recipient';
      const amt = Number(tx.amountBase || 0);
      if (tx.status === 'confirmed') return;
      netByName.set(fromName, (netByName.get(fromName) ?? 0) - amt);
      netByName.set(toName, (netByName.get(toName) ?? 0) + amt);
    });
    return Array.from(netByName.entries()).map(([name, net]) => ({ name, net }));
  }, [transactions]);

  const handleDispute = (txnId: string) => {
    setDisputeTxnId(txnId);
    setDisputeReason('');
  };

  const handleExecuteDispute = () => {
    if (!disputeTxnId) return;
    if (!disputeReason.trim()) {
      showToast.warning('Reason Required', 'Enter why this settlement transfer is disputed.');
      return;
    }
    disputePayment(
      {
        tripId,
        transactionId: disputeTxnId,
        reason: disputeReason.trim(),
      },
      {
        onSuccess: () => {
          setDisputeTxnId(null);
          setDisputeReason('');
          refreshAll();
        },
      },
    );
  };

  const handleRetryPayment = (txnId: string) => {
    retryPayment(
      { tripId, transactionId: txnId },
      {
        onSuccess: (res) => {
          refreshAll();
          if (res?.upiDeepLink) {
            setUpiModalLink(res.upiDeepLink);
          } else {
            showToast.info('Payment Retried', 'New payment attempt initialized.');
          }
        },
      },
    );
  };

  const toggleSelectTxn = (txnId: string) => {
    setSelectedTxnIds((prev) =>
      prev.includes(txnId) ? prev.filter((id) => id !== txnId) : [...prev, txnId],
    );
  };

  const handleSettleSelected = () => {
    if (selectedTxnIds.length === 0) return;
    settleSelected(
      { tripId, transactionIds: selectedTxnIds },
      {
        onSuccess: () => {
          setSelectedTxnIds([]);
          refreshAll();
        },
      },
    );
  };

  const handleExport = async (format: 'csv' | 'json') => {
    const data = await exportSettlement({ tripId, format });
    if (typeof window === 'undefined') return;
    const content =
      typeof data === 'string' ? data : JSON.stringify(data, null, 2);
    const mimeType = format === 'csv' ? 'text/csv;charset=utf-8;' : 'application/json';
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `settlement-${tripId}.${format}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast.success('Export Ready', `Downloaded ${format.toUpperCase()} settlement export.`);
  };
  const getBreakdownExpenses = (tx: TripSettlementTx) => {
    const linkedIds = Array.isArray(tx.settledExpenseIds) ? tx.settledExpenseIds : [];
    if (linkedIds.length > 0) {
      const idSet = new Set(linkedIds.map(String));
      const matched = allExpenses.filter((exp) => idSet.has(String(exp._id || exp.id || '')));
      if (matched.length > 0) return matched;
    }

    const fromId = getParticipantId(tx.from);
    const toId = getParticipantId(tx.to);
    const isConfirmed = (tx.status || '').toLowerCase() === 'confirmed';
    return allExpenses.filter((exp) => {
      const isPayer = exp.paidBy === toId;
      const isDebtor = (exp.splits || []).some(
        (s) => s.userId === fromId && (isConfirmed ? s.isPaid : !s.isPaid),
      );
      return isPayer && isDebtor;
    });
  };

  const hasCached = Boolean(settlementData);

  if (isLoading && !hasCached) {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <Skeleton height={48} />
        <Skeleton height={160} />
        <Skeleton height={220} />
      </div>
    );
  }

  if (isError && !settlementData) {
    return (
      <RetryErrorState
        title="Unable to Load Trip Settlement"
        message="We couldn't fetch the settlement breakdown for this trip."
        onRetry={refreshAll}
      />
    );
  }

  const renderTransferCard = (tx: TripSettlementTx, role: 'payer' | 'receiver' | 'observer') => {
    const status = (tx.status || 'pending').toLowerCase();
    const fromName = tx.fromName || 'Debtor';
    const toName = tx.toName || 'Recipient';
    const expanded = expandedTxnId === tx._id;
    const breakdown = getBreakdownExpenses(tx);
    const linkedCount =
      breakdown.length > 0
        ? breakdown.length
        : Array.isArray(tx.settledExpenseIds)
          ? tx.settledExpenseIds.length
          : 0;
    const statusLabel =
      status === 'confirmed'
        ? 'Confirmed'
        : status === 'initiated'
          ? role === 'receiver'
            ? 'Awaiting your confirmation'
            : 'Awaiting recipient confirmation'
          : status === 'disputed'
            ? 'Disputed'
            : status === 'rejected'
              ? 'Rejected · Retry Needed'
              : 'Pending';

    return (
      <Card key={tx._id} variant="outlined" padding="md" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {role === 'payer' && status === 'pending' && (
              <input
                type="checkbox"
                aria-label={`Select transfer to ${toName}`}
                checked={selectedTxnIds.includes(tx._id)}
                onChange={() => toggleSelectTxn(tx._id)}
                className="h-4 w-4 accent-current"
              />
            )}
            <span
              className="flex h-10 w-10 items-center justify-center rounded-full text-xs font-bold"
              style={{
                backgroundColor: 'var(--token-semantic-colors-accent-soft)',
                color: 'var(--token-semantic-colors-accent)',
              }}
            >
              {getInitials(role === 'payer' ? toName : fromName)}
            </span>
            <div>
              <Typography variant="body" weight="bold" color="textPrimary">
                {fromName} → {toName}
              </Typography>
              <div className="mt-0.5 flex flex-wrap items-center gap-2">
                <Badge
                  variant={
                    status === 'confirmed'
                      ? 'success'
                      : status === 'disputed' || status === 'rejected'
                        ? 'danger'
                        : status === 'initiated'
                          ? 'info'
                          : 'warning'
                  }
                  size="sm"
                >
                  {statusLabel}
                </Badge>
                <button
                  type="button"
                  onClick={() => setExpandedTxnId(expanded ? null : tx._id)}
                  className="text-xs font-medium underline"
                  style={{ color: 'var(--token-semantic-colors-accent)' }}
                >
                  {expanded
                    ? 'Hide breakdown'
                    : `${linkedCount} linked ${linkedCount === 1 ? 'expense' : 'expenses'}`}
                </button>
              </div>
            </div>
          </div>

          <Typography variant="h3" weight="bold" color="textPrimary" className="tabular-nums">
            {formatCurrency(tx.amountBase, baseCurrency)}
          </Typography>
        </div>

        {/* Action Strip */}
        <div className="flex flex-wrap gap-2">
          {role === 'payer' && status === 'pending' && (
            <>
              <Button
                variant="primary"
                size="sm"
                isLoading={isInitiating}
                onClick={() => handlePayNow(tx._id)}
              >
                Pay via UPI
              </Button>
              <Button
                variant="outline"
                size="sm"
                isLoading={isSettlingSingle}
                onClick={() => handleMarkSent(tx)}
              >
                Mark Paid (Cash/Bank)
              </Button>
            </>
          )}

          {role === 'payer' &&
            (status === 'rejected' || status === 'disputed' || status === 'initiated') && (
              <Button
                variant="outline"
                size="sm"
                isLoading={isRetrying}
                onClick={() => handleRetryPayment(tx._id)}
              >
                Retry Payment
              </Button>
            )}

          {role === 'receiver' && (status === 'pending' || status === 'rejected') && (
            <Button
              variant="outline"
              size="sm"
              isLoading={isReminding}
              onClick={() => remindPayer({ tripId, transactionId: tx._id })}
            >
              Send Reminder
            </Button>
          )}

          {role === 'receiver' && status === 'initiated' && (
            <>
              <Button
                variant="primary"
                size="sm"
                isLoading={isConfirming}
                onClick={() => handleConfirm(tx._id)}
              >
                Confirm Receipt
              </Button>
              <Button
                variant="danger"
                size="sm"
                isLoading={isRejecting}
                onClick={() => setRejectTxnId(tx._id)}
              >
                Reject
              </Button>
            </>
          )}

          {(isTripAdmin || role === 'payer' || role === 'receiver') &&
            status === 'pending' && (
              <Button
                variant="outline"
                size="sm"
                isLoading={isDisputing}
                onClick={() => handleDispute(tx._id)}
              >
                Dispute
              </Button>
            )}

          {/* WAK-10: Never show Revert after both sides confirm (status === 'confirmed') */}
          {(isTripAdmin || role === 'payer' || role === 'receiver') &&
            (status === 'initiated' || status === 'disputed') && (
              <Button
                variant="ghost"
                size="sm"
                isLoading={isReverting}
                onClick={() => handleRevert(tx._id)}
              >
                {status === 'initiated' ? 'Withdraw Claim' : 'Revert'}
              </Button>
            )}
        </div>

        {expanded && (
          <div
            className="space-y-2 rounded-xl border p-3"
            style={{
              borderColor: 'var(--token-semantic-colors-border-light)',
              backgroundColor: 'var(--token-semantic-colors-surface-muted)',
            }}
          >
            {breakdown.length === 0 ? (
              <Typography variant="caption" color="textSecondary">
                Aggregated net balance across settled and unsettled splits.
              </Typography>
            ) : (
              breakdown.map((exp) => (
                <div key={exp._id} className="flex items-center justify-between text-xs">
                  <span className="text-text-primary">{exp.title}</span>
                  <span className="font-semibold tabular-nums text-text-secondary">
                    {formatCurrency(exp.amountBase ?? exp.amount ?? 0, baseCurrency)}
                  </span>
                </div>
              ))
            )}
          </div>
        )}
      </Card>
    );
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => router.push(`/trips/${tripId}`)}
            leftIcon={<AppIcon name="arrow-left" size={18} />}
          >
            Trip
          </Button>
          <div>
            <Typography variant="h1" weight="bold" color="textPrimary">
              {trip?.title ? `${trip.title} · Settle Up` : 'Trip Settlement'}
            </Typography>
            <Typography variant="caption" color="textSecondary">
              Minimum-transfer settlement graph computed from all trip expenses.
            </Typography>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            isLoading={isExporting}
            onClick={() => void handleExport('csv')}
            leftIcon={<AppIcon name="download" size={16} />}
          >
            Export CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            isLoading={isExporting}
            onClick={() => void handleExport('json')}
            leftIcon={<AppIcon name="download" size={16} />}
          >
            Export JSON
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowHistory(true)}
            leftIcon={<AppIcon name="clock" size={16} />}
          >
            History
          </Button>
          <Button
            variant="outline"
            size="sm"
            isLoading={isCalculating}
            onClick={handleCalculate}
            leftIcon={<AppIcon name="refresh-cw" size={16} />}
          >
            Recalculate
          </Button>
          {selectedTxnIds.length > 0 && (
            <Button
              variant="secondary"
              size="sm"
              isLoading={isSettlingSelected}
              onClick={handleSettleSelected}
            >
              Settle Selected ({selectedTxnIds.length})
            </Button>
          )}
          {activeYouPay.some((t) => (t.status || 'pending') === 'pending') && (
            <Button
              variant="primary"
              size="sm"
              isLoading={isSettlingAll}
              onClick={handleSettleAll}
            >
              Settle All Owed
            </Button>
          )}
        </div>
      </div>

      {/* Balance Overview Card */}
      <GlassCard variant="prominent" padding="lg">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 tabular-nums">
          <div>
            <Typography variant="caption" color="textSecondary">
              YOU PAY
            </Typography>
            <p
              className="mt-1 text-2xl font-bold"
              style={{ color: 'var(--token-semantic-colors-negative)' }}
            >
              {formatCurrency(totalYouPay, baseCurrency)}
            </p>
          </div>
          <div>
            <Typography variant="caption" color="textSecondary">
              YOU RECEIVE
            </Typography>
            <p
              className="mt-1 text-2xl font-bold"
              style={{ color: 'var(--token-semantic-colors-positive)' }}
            >
              {formatCurrency(totalYouReceive, baseCurrency)}
            </p>
          </div>
          <div>
            <Typography variant="caption" color="textSecondary">
              NET BALANCE
            </Typography>
            <p
              className="mt-1 text-2xl font-bold"
              style={{
                color:
                  netBalance >= 0
                    ? 'var(--token-semantic-colors-positive)'
                    : 'var(--token-semantic-colors-negative)',
              }}
            >
              {netBalance >= 0 ? '+' : '−'}
              {formatCurrency(Math.abs(netBalance), baseCurrency)}
            </p>
          </div>
        </div>
      </GlassCard>

      {transactions.length > 0 || settlementSummary ? (
        <Card variant="outlined" padding="md" className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant={snapshotCounts.isFullySettled ? 'success' : 'info'}
              size="sm"
              label={snapshotCounts.isFullySettled ? 'Fully settled' : 'In progress'}
            />
            <Typography variant="caption" color="textSecondary">
              Confirmed {snapshotCounts.confirmed} of {snapshotCounts.total} · Pending{' '}
              {snapshotCounts.pending} · Awaiting confirmation {snapshotCounts.initiated} · Disputed{' '}
              {snapshotCounts.disputed}
            </Typography>
          </div>
          {typeof settlementSummary?.totalSpent === 'number' ? (
            <Typography variant="caption" weight="semibold" color="textPrimary">
              Total trip spend: {formatCurrency(settlementSummary.totalSpent, baseCurrency)}
            </Typography>
          ) : null}
        </Card>
      ) : null}

      {groupStandings.length > 0 && (
        <Card variant="outlined" padding="md" className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Typography variant="caption" weight="semibold" color="textSecondary">
              GROUP STANDINGS (MIN-CASH-FLOW OPTIMIZED · {transactions.length} TRANSFERS)
            </Typography>
          </div>
          <div className="flex flex-wrap gap-2">
            {groupStandings.map((member) => (
              <Badge
                key={member.name}
                variant={member.net >= 0 ? 'success' : 'danger'}
                size="sm"
              >
                {member.name}: {member.net >= 0 ? '+' : '−'}
                {formatCurrency(Math.abs(member.net), baseCurrency)}
              </Badge>
            ))}
          </div>
        </Card>
      )}

      {transactions.length === 0 ? (
        <Card variant="outlined" padding="lg">
          <EmptyState
            icon="check-circle"
            title="All Balanced!"
            description="All trip expenses are either settled or no transfers are currently needed."
            actionLabel="Recalculate Transfers"
            onAction={handleCalculate}
          />
        </Card>
      ) : (
        <div className="space-y-6">
          {activeYouPay.length > 0 && (
            <section className="space-y-3">
              <Typography variant="h3" weight="bold" color="textPrimary">
                Payments You Owe ({activeYouPay.length})
              </Typography>
              {activeYouPay.map((t) => renderTransferCard(t, 'payer'))}
            </section>
          )}

          {activeYouReceive.length > 0 && (
            <section className="space-y-3">
              <Typography variant="h3" weight="bold" color="textPrimary">
                Payments To Receive ({activeYouReceive.length})
              </Typography>
              {activeYouReceive.map((t) => renderTransferCard(t, 'receiver'))}
            </section>
          )}

          {activeOtherTransfers.length > 0 && (
            <section className="space-y-3">
              <Typography variant="h3" weight="bold" color="textPrimary">
                Other Group Transfers ({activeOtherTransfers.length})
              </Typography>
              {activeOtherTransfers.map((t) => renderTransferCard(t, 'observer'))}
            </section>
          )}

          {confirmedTransfers.length > 0 && (
            <section className="space-y-3">
              <Typography variant="h3" weight="bold" color="textPrimary">
                Settlement History · Completed ({confirmedTransfers.length})
              </Typography>
              {confirmedTransfers.map((t) =>
                renderTransferCard(t, isFromMe(t) ? 'payer' : isToMe(t) ? 'receiver' : 'observer'),
              )}
            </section>
          )}
        </div>
      )}

      {/* WAK-12: Offline Payment Claim Confirmation Modal */}
      <Modal
        isOpen={Boolean(claimModalTxn)}
        onClose={() => setClaimModalTxn(null)}
        title="Confirm Offline Payment Claim"
        description="This only records an offline payment you have already made. No money is moved inside Wakeru."
      >
        {claimModalTxn ? (
          <div className="space-y-4">
            <div
              className="rounded-xl border p-3.5 space-y-1.5"
              style={{
                borderColor: 'var(--token-semantic-colors-border-light)',
                backgroundColor: 'var(--token-semantic-colors-surface-muted)',
              }}
            >
              <div className="flex items-center justify-between">
                <Typography variant="caption" color="textSecondary">
                  Payee
                </Typography>
                <Typography variant="bodySm" weight="bold" color="textPrimary">
                  {claimModalTxn.toName || 'Recipient'}
                </Typography>
              </div>
              <div className="flex items-center justify-between">
                <Typography variant="caption" color="textSecondary">
                  Amount
                </Typography>
                <Typography variant="bodySm" weight="bold" color="textPrimary" className="tabular-nums">
                  {formatCurrency(claimModalTxn.amountBase, baseCurrency)}
                </Typography>
              </div>
            </div>

            <div className="space-y-1.5">
              <Typography variant="caption" weight="semibold" color="textSecondary">
                Payment Method
              </Typography>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { key: 'cash', label: 'Cash' },
                    { key: 'bank_transfer', label: 'Bank Transfer' },
                    { key: 'upi', label: 'UPI' },
                    { key: 'other', label: 'Other' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setClaimMethod(opt.key)}
                    className="rounded-xl border px-3 py-2 text-xs font-semibold text-left cursor-pointer"
                    style={{
                      borderColor:
                        claimMethod === opt.key
                          ? 'var(--token-semantic-colors-accent)'
                          : 'var(--token-semantic-colors-border-default)',
                      backgroundColor:
                        claimMethod === opt.key
                          ? 'var(--token-semantic-colors-accent-soft)'
                          : 'var(--token-semantic-colors-surface-raised)',
                      color: 'var(--token-semantic-colors-text-primary)',
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <Input
              label="Reference Note (Optional)"
              placeholder="e.g. Paid in cash after dinner"
              value={claimNote}
              onChangeText={setClaimNote}
            />

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setClaimModalTxn(null)}>
                Cancel
              </Button>
              <Button variant="primary" isLoading={isSettlingSingle} onClick={handleConfirmSendClaim}>
                Send payment claim
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* UPI Deep Link Modal */}
      <Modal
        isOpen={Boolean(upiModalLink)}
        onClose={() => setUpiModalLink(null)}
        title="Open UPI Payment"
        description="Launch your UPI payment link on mobile or copy it for a mobile wallet."
      >
        <div className="space-y-4">
          <Typography variant="caption" color="textSecondary" className="break-all">
            {upiModalLink}
          </Typography>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setUpiModalLink(null)}>
              Close
            </Button>
            {upiModalLink && (
              <a
                href={upiModalLink}
                className="inline-flex items-center justify-center rounded-xl px-4 py-2 text-sm font-semibold"
                style={{
                  backgroundColor: 'var(--token-semantic-colors-accent)',
                  color: 'var(--token-semantic-colors-accent-on)',
                }}
              >
                Open UPI App
              </a>
            )}
          </div>
        </div>
      </Modal>

      {/* Reject Reason Modal */}
      <Modal
        isOpen={Boolean(rejectTxnId)}
        onClose={() => setRejectTxnId(null)}
        title="Reject Payment Claim"
        description="Let the payer know why this payment could not be verified."
      >
        <div className="space-y-4">
          <Input
            label="Reason"
            placeholder="e.g. Payment not received in bank statement"
            value={rejectReason}
            onChangeText={setRejectReason}
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRejectTxnId(null)}>
              Cancel
            </Button>
            <Button variant="danger" isLoading={isRejecting} onClick={handleExecuteReject}>
              Reject Payment
            </Button>
          </div>
        </div>
      </Modal>

      {/* Dispute Reason Modal */}
      <Modal
        isOpen={Boolean(disputeTxnId)}
        onClose={() => setDisputeTxnId(null)}
        title="Dispute Settlement Transfer"
        description="Provide a reason so trip admins and participants can review this transfer."
      >
        <div className="space-y-4">
          <Input
            label="Dispute reason"
            placeholder="e.g. Duplicate transfer or incorrect split"
            value={disputeReason}
            onChangeText={setDisputeReason}
            required
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDisputeTxnId(null)}>
              Cancel
            </Button>
            <Button variant="danger" isLoading={isDisputing} onClick={handleExecuteDispute}>
              Flag Dispute
            </Button>
          </div>
        </div>
      </Modal>

      {/* History Modal */}
      <Modal
        isOpen={showHistory}
        onClose={() => setShowHistory(false)}
        title="Settlement Audit History"
        size="lg"
      >
        {historyLoading ? (
          <Skeleton height={160} />
        ) : historyItems.length === 0 ? (
          <Typography variant="body" color="textSecondary">
            No settlement history events recorded yet for this trip.
          </Typography>
        ) : (
          <div className="space-y-3">
            {historyItems.map((entry, idx) => {
              const linkedTx = entry.transactionId
                ? transactions.find(
                    (tx) => String(tx._id) === String(entry.transactionId),
                  )
                : undefined;
              const fromLabel = entry.fromName || linkedTx?.fromName || 'Member';
              const toLabel =
                entry.toName ||
                linkedTx?.toName ||
                entry.metadata?.toName ||
                'Member';
              const displayAmount = Number(
                entry.amount ?? entry.amountBase ?? linkedTx?.amountBase ?? 0,
              );
              const timestamp = entry.timestamp || entry.createdAt;
              const detailNote =
                entry.notes || entry.metadata?.notes || entry.metadata?.reason;

              return (
                <div
                  key={entry._id || `${entry.action || 'evt'}-${idx}`}
                  className="rounded-xl border p-3"
                  style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <Typography variant="body" weight="semibold" color="textPrimary">
                      {fromLabel} → {toLabel}
                    </Typography>
                    <Typography variant="body" weight="bold" color="textPrimary" className="tabular-nums">
                      {formatCurrency(displayAmount, baseCurrency)}
                    </Typography>
                  </div>
                  <Typography variant="caption" color="textSecondary">
                    {(entry.action || 'UPDATED').replace(/_/g, ' ').toUpperCase()}
                    {timestamp ? ` · ${formatDate(timestamp)}` : ''}
                    {detailNote ? ` · ${detailNote}` : ''}
                  </Typography>
                </div>
              );
            })}
          </div>
        )}
      </Modal>
    </div>
  );
}
