'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/features/auth/AuthContext';
import { useInfiniteTripExpenses } from '@/hooks/useExpenses';
import {
  useCalculateSettlement,
  useConfirmTransaction,
  useDisputePayment,
  useExportSettlement,
  useGetPaymentLink,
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
import { getActiveQueryScope, type QueryScope } from '@/lib/queryScope';
import { useRegionStore } from '@/stores/region.store';
import { formatReviewedPayerAmount, reviewPayerTransfer, samePayerReview, payerReportBody, payerReportReceipt, reviewedPayerLinkProof, type PayerAction, type PayerReview } from '@/lib/settlementPayerReview';
import { isOutstandingSettlement, isVerifiedSettlementCsvExport, isVerifiedSettlementJsonExport, reviewedSettlementStatus, settlementStatusSnapshot } from '@/lib/settlementStatusSnapshot';
import { isExactSettlementParticipant, reviewedClaimId, reviewSettlementReversal, reversalReceipt, type ReversalReceipt } from '@/lib/settlementClaimReview';
import { showConfirmDialog } from '@/stores/dialog.store';
import { showToast } from '@/stores/toast.store';
import type { IExpense } from '@/types/expense.types';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { EmptyState, RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
import { Input } from '@/design-system/components/Input';
import { Modal } from '@/design-system/components/Modal';
import { ScrollableTabs } from '@/design-system/components/SegmentedControl';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/components/Table';
import { Typography } from '@/design-system/components/Typography';
import {
  ViewModeToggle,
  type LedgerViewMode,
} from '@/design-system/components/ViewModeToggle';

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
  baseCurrency?:string;
  claimedAmountBase?: number;
  status?: string;
  paymentMethod?: string;
  claimId?: string | null;
  version?: number;
  settledExpenseIds?: string[];
  initiatedAt?: string;
  confirmedAt?: string;
  disputeReason?: string;
  rejectionReason?: string;
  explanation?: string;
}

interface HistoryRecord {
  _id?: string;
  action?: string;
  actorUid?: string;
  actorName?: string;
  transactionId?: string;
  amount?: number;
  amountBase?: number;
  fromName?: string;
  toName?: string;
  timestamp?: string;
  createdAt?: string;
  notes?: string;
  isLegacyPreserved?: boolean;
  metadata?: {
    notes?: string;
    reason?: string;
    fromName?: string;
    toName?: string;
    rejectedBy?: string;
    previousStatus?: string;
    isLegacyPreserved?: boolean;
  };
}

type SettlementFilter = 'all' | 'you_owe' | 'to_receive' | 'awaiting' | 'completed';

function getParticipantCandidateIds(p: unknown): string[] {
  if (!p) return [];
  if (typeof p === 'string') return [p.trim()];
  if (typeof p === 'object') {
    const obj = p as ParticipantRef;
    return [obj.userId, obj.firebaseUid, obj._id, obj.id]
      .filter(Boolean)
      .map((v) => String(v).trim());
  }
  return [];
}

function statusBadgeVariant(
  status: string,
): 'success' | 'danger' | 'info' | 'warning' {
  if (status === 'confirmed') return 'success';
  if (status === 'disputed' || status === 'rejected') return 'danger';
  if (status === 'initiated') return 'info';
  return 'warning';
}

function formatStatusLabel(
  status: string,
  role: 'payer' | 'receiver' | 'observer',
): string {
  if (status === 'confirmed') return 'Confirmed';
  if (status === 'initiated') {
    return role === 'receiver' ? 'Confirm Receipt' : 'Awaiting Confirmation';
  }
  if (status === 'disputed') return 'Disputed';
  if (status === 'rejected') return 'Rejected · Retry';
  return status === 'pending' ? 'Pending' : 'Status unavailable';
}

export function TripSettlementClient({ tripId }: { tripId: string }) {
  const { user }=useAuth();
  const region=useRegionStore(state=>state.regionCode);
  const scope=getActiveQueryScope();
  if(!user?._id||scope.userId!==user._id||scope.region!==region)return <Skeleton height={280} />;
  return <ScopedTripSettlementClient key={JSON.stringify([scope.userId,scope.region,tripId])} tripId={tripId} scope={scope}/>;
}
function ScopedTripSettlementClient({tripId,scope}:{tripId:string;scope:QueryScope}){
  const router = useRouter();
  const reviewTransferId=useSearchParams().get('reviewTransfer');
  const { user } = useAuth();
  const payerMounted=useRef(false);
  useEffect(()=>{payerMounted.current=true;return ()=>{payerMounted.current=false;};},[]);
  const payerScopeCurrent=()=>{const active=getActiveQueryScope();return payerMounted.current&&active.userId===scope.userId&&active.region===scope.region;};
  const payerLock=useRef(false);
  const [payerPreparing,setPayerPreparing]=useState(false);
  const [payerClaimReview,setPayerClaimReview]=useState<PayerReview|null>(null);
  const [upiReview,setUpiReview]=useState<PayerReview|null>(null);

  const [viewMode, setViewMode] = useState<LedgerViewMode>('table');
  const [filter, setFilter] = useState<SettlementFilter>('all');
  const [showHistory, setShowHistory] = useState(false);
  const [expandedTxnId, setExpandedTxnId] = useState<string | null>(null);
  const [breakdownModalTxn, setBreakdownModalTxn] = useState<TripSettlementTx | null>(null);
  const [upiModalLink, setUpiModalLink] = useState<string | null>(null);
  const reversalReceiptRef=useRef<ReversalReceipt|null>(null);
  const [rejectTxnId, setRejectTxnId] = useState<string | null>(null);
  const [rejectClaimId, setRejectClaimId] = useState<string | undefined>(undefined);
  const [rejectReason, setRejectReason] = useState('');
  const [disputeTxnId, setDisputeTxnId] = useState<string | null>(null);
  const [disputeReason, setDisputeReason] = useState('');
  const [selectedTxnIds, setSelectedTxnIds] = useState<string[]>([]);
  const [claimModalTxn, setClaimModalTxn] = useState<TripSettlementTx | null>(null);
  const [claimAmount, setClaimAmount] = useState('');
  const [claimMethod, setClaimMethod] = useState<'cash' | 'bank_transfer' | 'upi' | 'other'>('cash');
  const [claimNote, setClaimNote] = useState('');

  const { data: trip } = useTrip(tripId);
  const {
    data: settlementData,
    isLoading,
    isFetching,
    isError,
    refetch: refetchSettlement,
  } = useSettlement(tripId, { refetchInterval: 8_000 });
  const { data: settlementSummary, refetch: refetchSummary } =
    useSettlementSummary(tripId, { refetchInterval: 8_000 });
  const { data: expensesData, refetch: refetchExpenses } = useInfiniteTripExpenses(tripId, {
    view: 'full',
  });
  const {
    data: historyRaw,
    isLoading: historyLoading,
    isError: historyError,
    refetch: retryHistory,
  } = useSettlementHistory(tripId);

  const { mutate: calculateSettlement, isPending: isCalculating } = useCalculateSettlement();
  const { mutateAsync: getPaymentLink, isPending: isInitiating } = useGetPaymentLink();
  const { mutateAsync: retryPayment, isPending: isRetrying } = useRetryPayment();
  const { mutateAsync: settleSingle, isPending: isSettlingSingle } = useSettleSingle();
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
        [user?.firebaseUid, user?._id, user?.id]
          .filter(Boolean)
          .map((id) => String(id).trim()),
      ),
    [user],
  );
  const currentNameLower = (user?.displayName || '').trim().toLowerCase();

  const settlementRecord = (settlementData as
    | {
        settlement?: {
          tripId?:string;
          transactions?: TripSettlementTx[];
          baseCurrency?: string;
          totalTransactions?: number;
          pendingCount?: number;
          initiatedCount?: number;
          confirmedCount?: number;
          disputedCount?: number;
          isFullySettled?: boolean;
          isStale?: boolean;
        };
      }
    | undefined)?.settlement;
  const claimReviewCurrent=settlementRecord?.tripId===tripId&&!isError&&!isFetching&&!settlementRecord?.isStale;
  const transactions = useMemo(
    () => settlementRecord?.transactions ?? [],
    [settlementRecord],
  );
  const baseCurrency = settlementRecord?.baseCurrency || trip?.baseCurrency || 'INR';

  const snapshotCounts = useMemo(() => settlementStatusSnapshot(transactions), [transactions]);
  const statusCoverageVerified = snapshotCounts.unknown === 0;

  const allExpenses = useMemo<IExpense[]>(
    () => expensesData?.pages.flatMap((p) => p?.expenses ?? p?.items ?? []) ?? [],
    [expensesData],
  );

  const memberNameLookup = useMemo(() => {
    const byId = new Map<string, string>();
    for (const m of trip?.members ?? []) {
      const name = (m.displayName || m.name || '').trim().toLowerCase();
      if (!name) continue;
      if (m.userId) byId.set(String(m.userId).trim(), name);
      if (m.id) byId.set(String(m.id).trim(), name);
    }
    return byId;
  }, [trip?.members]);

  const historyItems = useMemo<HistoryRecord[]>(() => {
    if (Array.isArray(historyRaw)) return historyRaw as HistoryRecord[];
    const wrapped = historyRaw as { history?: HistoryRecord[]; data?: HistoryRecord[] } | undefined;
    if (Array.isArray(wrapped?.history)) return wrapped.history;
    if (Array.isArray(wrapped?.data)) return wrapped.data;
    return [];
  }, [historyRaw]);

  const isFromMe = (tx: TripSettlementTx) => {
    const ids = getParticipantCandidateIds(tx.from);
    if (ids.some((id) => currentUids.has(id))) return true;
    return Boolean(
      tx.fromName &&
        currentNameLower &&
        tx.fromName.trim().toLowerCase() === currentNameLower,
    );
  };

  const isToMe = (tx: TripSettlementTx) => {
    const ids = getParticipantCandidateIds(tx.to);
    if (ids.some((id) => currentUids.has(id))) return true;
    return Boolean(
      tx.toName &&
        currentNameLower &&
        tx.toName.trim().toLowerCase() === currentNameLower,
    );
  };

  const getRoleForTxn = (tx: TripSettlementTx): 'payer' | 'receiver' | 'observer' => {
    if (isFromMe(tx)) return 'payer';
    if (isToMe(tx)) return 'receiver';
    return 'observer';
  };

  const youPay = transactions.filter((t) => isFromMe(t));
  const youReceive = transactions.filter((t) => isToMe(t));

  const activeYouPay = youPay.filter((t) => isOutstandingSettlement(t.status));
  const activeYouReceive = youReceive.filter((t) => isOutstandingSettlement(t.status));
  const awaitingConfirmCount = snapshotCounts.initiated;
  const completedCount = snapshotCounts.confirmed;

  const totalYouPay = activeYouPay.reduce((sum, t) => sum + (t.amountBase || 0), 0);
  const totalYouReceive = activeYouReceive.reduce((sum, t) => sum + (t.amountBase || 0), 0);
  const netBalance = totalYouReceive - totalYouPay;

  const filteredTransactions = useMemo(() => {
    if (filter === 'you_owe') {
      return transactions.filter((t) => isFromMe(t) && isOutstandingSettlement(t.status));
    }
    if (filter === 'to_receive') {
      return transactions.filter((t) => isToMe(t) && isOutstandingSettlement(t.status));
    }
    if (filter === 'awaiting') {
      return transactions.filter((t) => reviewedSettlementStatus(t.status) === 'initiated');
    }
    if (filter === 'completed') {
      return transactions.filter((t) => reviewedSettlementStatus(t.status) === 'confirmed');
    }
    return transactions;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transactions, filter, currentUids, currentNameLower]);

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

  const currentPayerReview=(tx:TripSettlementTx,action:PayerAction)=>
    claimReviewCurrent?reviewPayerTransfer(tx,currentUids,tripId,settlementRecord,action):null;
  const warnPayerReview=()=>{
    showToast.info('Review current transfer','Refresh and review the current amount, currency and claim before continuing. No payment was submitted.');
    refreshAll();
  };
  const freshPayerReview=async(review:PayerReview,action:PayerAction)=>{
    if(!payerScopeCurrent())return false;
    const result=await refetchSettlement();
    if(!payerScopeCurrent()||result.isError||!result.data?.settlement)return false;
    const snapshot=result.data.settlement;
    const current=snapshot.transactions?.find(tx=>(tx._id||tx.id)===review.transactionId);
    return samePayerReview(review,reviewPayerTransfer(current,currentUids,tripId,snapshot,action));
  };
  const handlePayNow = async(tx:TripSettlementTx)=>{
    const review=currentPayerReview(tx,'payment-link');
    if(!review||!payerScopeCurrent()){warnPayerReview();return;}
    if(payerLock.current)return;
    payerLock.current=true;setPayerPreparing(true);
    try{
      if(!await freshPayerReview(review,'payment-link')){if(payerScopeCurrent())warnPayerReview();return;}
      const result=await getPaymentLink({tripId,transactionId:review.transactionId});
      if(!payerScopeCurrent())return;
      const link=reviewedPayerLinkProof(result,review);
      if(link&&await freshPayerReview(review,'payment-link')){
        if(!payerScopeCurrent())return;
        setUpiReview(review);setUpiModalLink(link);
      }else{
        if(payerScopeCurrent())showToast.warning('UPI link not verified','Review the current transfer and verify the recipient outside Wakeru before paying. No payment was recorded.');
      }
    }catch{
      if(payerScopeCurrent())showToast.warning('UPI unavailable','No payment was recorded. Verify the current recipient and amount before paying outside Wakeru.');
    }finally{
      payerLock.current=false;if(payerScopeCurrent())setPayerPreparing(false);
    }
  };

  const handleConfirm = (tx:TripSettlementTx) => {
    const claimId=reviewedClaimId(tx);
    if(!claimReviewCurrent||claimId===undefined||typeof tx.to!=='string'||!currentUids.has(tx.to)){
      showToast.info('Review latest claim','Refresh the settlement before confirming a payment.');
      refreshAll();
      return;
    }
    confirmTransaction(
      { tripId, transactionId: tx._id, claimId:claimId??undefined },
      { onSuccess: refreshAll,onError:refreshAll },
    );
  };

  const handleMarkSent = (tx: TripSettlementTx) => {
    const review=currentPayerReview(tx,'settle');
    if(!review||!payerScopeCurrent()){warnPayerReview();return;}
    setClaimMethod('cash');setClaimNote('');setClaimAmount('');
    setPayerClaimReview(review);setClaimModalTxn(tx);
  };
  const handleConfirmSendClaim = async () => {
    if(!claimModalTxn||!payerClaimReview||payerLock.current||!payerScopeCurrent())return;
    const review=payerClaimReview;
    const body=payerReportBody(review,claimAmount,claimMethod,claimNote);
    if(!body){showToast.error('Invalid payment amount','Enter an exact positive amount in the reviewed currency, no greater than the outstanding balance.');return;}
    payerLock.current=true;setPayerPreparing(true);
    try{
      if(!await freshPayerReview(review,'settle')){if(payerScopeCurrent())warnPayerReview();return;}
      const receipt=await payerReportReceipt(scope,review,body,'settle',{getItem:key=>window.sessionStorage.getItem(key),setItem:(key,value)=>window.sessionStorage.setItem(key,value)});
      if(!payerScopeCurrent())return;
      if('error' in receipt){showToast.warning('Report not submitted',receipt.error);return;}
      await settleSingle({review,scope,body,idempotencyKey:receipt.key});
      if(!payerScopeCurrent())return;
      setClaimModalTxn(null);setPayerClaimReview(null);setClaimNote('');refreshAll();
    }catch{
      // Hook already reports uncertain mutation outcomes. Keep the draft and receipt.
      if(payerScopeCurrent())refreshAll();
    }finally{payerLock.current=false;if(payerScopeCurrent())setPayerPreparing(false);}
  };

  const handleRevert = (tx:TripSettlementTx) => {
    const review=claimReviewCurrent?reviewSettlementReversal(tx,currentUids,tripId,settlementRecord?.tripId):null;
    if(!review){
      showToast.info('Review latest claim','Refresh and confirm the current claim identity before withdrawing.');
      refreshAll();
      return;
    }
    const scope=getActiveQueryScope();
    const receipt=reversalReceipt(reversalReceiptRef.current,scope,review,()=>globalThis.crypto?.randomUUID?.());
    if(!receipt){
      showToast.error('Secure withdrawal unavailable','Refresh in a secure browser before submitting.');
      return;
    }
    reversalReceiptRef.current=receipt;
    showConfirmDialog({
      title: review.claimId!==null?'Undo Payment Claim?':'Revert Unconfirmed Transfer?',
      message: review.claimId!==null
        ? 'This withdraws only the reviewed unconfirmed payment claim and resets its transfer back to pending.'
        : 'This resets the reviewed legacy unconfirmed transfer to pending, without closing a named claim.',
      confirmLabel: review.claimId!==null?'Withdraw Claim':'Revert Transfer',
      destructive: true,
      onConfirm: () => {
        revertPayment(
          {review,scope,idempotencyKey:receipt.key},
          {onSuccess:refreshAll,onError:refreshAll},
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
        claimId: rejectClaimId,
      },
      {
        onError:refreshAll,
        onSuccess: () => {
          setRejectTxnId(null);
          setRejectClaimId(undefined);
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
      if (!isOutstandingSettlement(tx.status)) return;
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

  const handleRetryPayment = (tx:TripSettlementTx) => {
    const review=currentPayerReview(tx,'retry');
    if(!review||!payerScopeCurrent()){warnPayerReview();return;}
    showConfirmDialog({
      title:'Retry your payment report?',
      message:'Only retry the reviewed '+formatReviewedPayerAmount(review)+' payment report if you have already paid the recipient outside Wakeru. This does not send money.',
      confirmLabel:'Retry payment report',
      onConfirm:async()=>{
        if(payerLock.current||!payerScopeCurrent())return;
        payerLock.current=true;setPayerPreparing(true);
        try{
          if(!await freshPayerReview(review,'retry')){if(payerScopeCurrent())warnPayerReview();return;}
          const body=payerReportBody(review,'');
          if(!body)return;
          const receipt=await payerReportReceipt(scope,review,body,'retry',{getItem:key=>window.sessionStorage.getItem(key),setItem:(key,value)=>window.sessionStorage.setItem(key,value)});
          if(!payerScopeCurrent())return;
          if('error' in receipt){showToast.warning('Report not submitted',receipt.error);return;}
          await retryPayment({review,scope,body,idempotencyKey:receipt.key});
          if(payerScopeCurrent())refreshAll();
        }catch{if(payerScopeCurrent())refreshAll();}
        finally{payerLock.current=false;if(payerScopeCurrent())setPayerPreparing(false);}
      },
    });
  };

  const toggleSelectTxn = (txnId: string) => {
    setSelectedTxnIds((prev) =>
      prev.includes(txnId) ? prev.filter((id) => id !== txnId) : [...prev, txnId],
    );
  };

  const handleSettleSelected = () => {
    if (selectedTxnIds.length === 0) return;
    if (selectedTxnIds.some(id => !transactions.some(tx => tx._id === id && reviewedSettlementStatus(tx.status) === 'pending'))) {
      setSelectedTxnIds([]);
      showToast.info('Review current transfers','One or more selected transfers are no longer pending.');
      refreshAll();
      return;
    }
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
    let data: Awaited<ReturnType<typeof exportSettlement>>;
    try {
      data = await exportSettlement({ tripId, format });
    } catch {
      return; // mutation hook reports the request failure
    }
    let json:unknown;
    if (format === 'json') {
      try { json = JSON.parse(data); } catch { json = undefined; }
    }
    if (format === 'csv' ? !isVerifiedSettlementCsvExport(data) : !isVerifiedSettlementJsonExport(json)) {
      showToast.error('Export unavailable','The server export has unverified status counts or payment-link data. Refresh and retry after the export is verified.');
      return;
    }
    if (typeof window === 'undefined') return;
    const content = data;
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

  const getBreakdownExpenses = (tx: TripSettlementTx): IExpense[] => {
    const linkedIds = Array.isArray(tx.settledExpenseIds) ? tx.settledExpenseIds : [];
    if (linkedIds.length > 0) {
      const idSet = new Set(linkedIds.map(String));
      const matched = allExpenses.filter((exp) => idSet.has(String(exp._id || exp.id || '')));
      if (matched.length > 0) return matched;
    }

    const fromIds = new Set(getParticipantCandidateIds(tx.from));
    const toIds = new Set(getParticipantCandidateIds(tx.to));
    const fromNameLower = (tx.fromName || '').trim().toLowerCase();
    const toNameLower = (tx.toName || '').trim().toLowerCase();
    const isConfirmed = reviewedSettlementStatus(tx.status) === 'confirmed';

    const matchesPerson = (
      rawParty: unknown,
      targetIds: Set<string>,
      targetNameLower: string,
    ): boolean => {
      const partyIds = getParticipantCandidateIds(rawParty);
      if (partyIds.some((id) => targetIds.has(id))) return true;
      if (typeof rawParty === 'object' && rawParty !== null) {
        const obj = rawParty as ParticipantRef;
        if (obj.displayName && targetNameLower && obj.displayName.trim().toLowerCase() === targetNameLower) {
          return true;
        }
      }
      return partyIds.some((id) => {
        const mappedName = memberNameLookup.get(id);
        return Boolean(mappedName && targetNameLower && mappedName === targetNameLower);
      });
    };

    const directMatches = allExpenses.filter((exp) => {
      const isPayerTo = matchesPerson(exp.paidBy, toIds, toNameLower);
      const isDebtorFrom = (exp.splits || []).some(
        (s) =>
          matchesPerson(s.userId, fromIds, fromNameLower) &&
          (isConfirmed ? s.isPaid : !s.isPaid),
      );
      return isPayerTo && isDebtorFrom;
    });

    if (directMatches.length > 0) return directMatches;

    // Fallback when DebtSimplifier merged transitive chains (A -> B -> C becomes A -> C)
    if (!isConfirmed) {
      return allExpenses.filter((exp) =>
        (exp.splits || []).some(
          (s) => !s.isPaid && matchesPerson(s.userId, fromIds, fromNameLower),
        ),
      );
    }

    return [];
  };

  const renderTransferActions = (
    tx: TripSettlementTx,
    role: 'payer' | 'receiver' | 'observer',
    compact = false,
  ) => {
    const status = reviewedSettlementStatus(tx.status);
    const btnSize = 'sm' as const;
    if (status === 'unknown') return <Typography variant="caption" color="textTertiary">Status unavailable. Refresh to review.</Typography>;
    const exactReceiver=typeof tx.to==='string'&&currentUids.has(tx.to);
    const claimIdentity=reviewedClaimId(tx);
    const canConfirmClaim=claimReviewCurrent&&claimIdentity!==undefined;
    const canReviewReversal=claimReviewCurrent&&Boolean(reviewSettlementReversal(tx,currentUids,tripId,settlementRecord?.tripId));


    return (
      <div className={`flex flex-wrap items-center gap-1.5 ${compact ? 'justify-end' : ''}`}>
        {role === 'payer' && status === 'pending' ? (
          <>
            <Button
              variant="primary"
              size={btnSize}
              isLoading={isInitiating}
              disabled={payerPreparing||!currentPayerReview(tx,'payment-link')}
              onClick={() => void handlePayNow(tx)}
            >
              Open UPI App
            </Button>
            <Button
              variant="outline"
              size={btnSize}
              isLoading={isSettlingSingle}
              disabled={payerPreparing||!currentPayerReview(tx,'settle')}
              onClick={() => handleMarkSent(tx)}
            >
              Mark Paid
            </Button>
          </>
        ) : null}

        {role === 'payer' &&
        (status === 'rejected' || status === 'disputed' || (status === 'initiated' && tx.claimedAmountBase === tx.amountBase)) ? (
          <Button
            variant="outline"
            size={btnSize}
            isLoading={isRetrying}
            disabled={payerPreparing||!currentPayerReview(tx,'retry')}
            onClick={() => handleRetryPayment(tx)}
          >
            Retry
          </Button>
        ) : null}

        {role === 'receiver' && (status === 'pending' || status === 'rejected') ? (
          <Button
            variant="outline"
            size={btnSize}
            isLoading={isReminding}
            onClick={() => remindPayer({ tripId, transactionId: tx._id })}
          >
            Remind
          </Button>
        ) : null}

        {exactReceiver && status === 'initiated' ? (
          <>
            <Button
              variant="primary"
              size={btnSize}
              isLoading={isConfirming}
              disabled={!canConfirmClaim}
              onClick={() => handleConfirm(tx)}
            >
              Confirm
            </Button>
            <Button
              variant="danger"
              size={btnSize}
              isLoading={isRejecting}
              disabled={!canConfirmClaim}
              onClick={() => {
                if(!canConfirmClaim)return;
                setRejectTxnId(tx._id);
                setRejectClaimId(claimIdentity??undefined);
              }}
            >
              Reject
            </Button>
            {!canConfirmClaim && <Typography variant="caption" color="textTertiary">Refresh to review the current claim.</Typography>}
          </>
        ) : null}

        {(role === 'payer' || role === 'receiver') && status === 'pending' ? (
          <Button
            variant="ghost"
            size={btnSize}
            isLoading={isDisputing}
            onClick={() => handleDispute(tx._id)}
          >
            Dispute
          </Button>
        ) : null}

        {/* Confirmed settlements are strictly locked — never expose Revert after confirmation */}
        {isExactSettlementParticipant(tx,currentUids) &&
        (status === 'initiated' || status === 'disputed') ? (
          <>
            <Button
              variant="ghost"
              size={btnSize}
              isLoading={isReverting}
              disabled={!canReviewReversal}
              onClick={() => handleRevert(tx)}
            >
              {status === 'initiated' ? 'Withdraw' : 'Revert'}
            </Button>
            {!canReviewReversal && <Typography variant="caption" color="textTertiary">Claim identity unavailable. Refresh before withdrawal.</Typography>}
          </>
        ) : null}

        {role === 'observer' && status !== 'confirmed' ? (
          <Typography variant="caption" color="textTertiary">
            Participant action only
          </Typography>
        ) : null}
      </div>
    );
  };

  const hasCached = Array.isArray(settlementRecord?.transactions);
  const balancesUpdating = isFetching || isCalculating;
  const balancesStale = Boolean(settlementRecord?.isStale);

  if ((isLoading || balancesUpdating) && (!hasCached || transactions.length === 0)) {
    return (
      <div className="w-full space-y-4">
        <Skeleton height={48} />
        <Skeleton height={130} />
        <Skeleton height={240} />
      </div>
    );
  }

  if (isError || !hasCached) {
    return (
      <RetryErrorState
        title="Unable to Load Trip Settlement"
        message="We couldn't fetch the settlement breakdown for this trip."
        onRetry={refreshAll}
      />
    );
  }

  if (balancesStale && transactions.length === 0) {
    return (
      <RetryErrorState
        title="Settlement needs recalculation"
        message="The last balance snapshot is out of date. Recalculate before treating this trip as settled."
        onRetry={handleCalculate}
      />
    );
  }

  const renderTransferCard = (tx: TripSettlementTx, role: 'payer' | 'receiver' | 'observer') => {
    const status = reviewedSettlementStatus(tx.status);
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
    const statusLabel = formatStatusLabel(status, role);

    return (
      <Card key={tx._id} variant="outlined" padding="md" className="flex flex-col justify-between gap-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            {role === 'payer' && status === 'pending' ? (
              <input
                type="checkbox"
                aria-label={`Select transfer to ${toName}`}
                checked={selectedTxnIds.includes(tx._id)}
                onChange={() => toggleSelectTxn(tx._id)}
                className="h-4 w-4 shrink-0 accent-current"
              />
            ) : null}
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold"
              style={{
                backgroundColor: 'var(--token-semantic-colors-accent-soft)',
                color: 'var(--token-semantic-colors-accent)',
              }}
            >
              {getInitials(role === 'payer' ? toName : fromName)}
            </span>
            <div className="min-w-0">
              <Typography variant="bodySm" weight="bold" color="textPrimary" truncate>
                {fromName} → {toName}
              </Typography>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <Badge variant={statusBadgeVariant(status)} size="sm" label={statusLabel} />
                <button
                  type="button"
                  onClick={() => setExpandedTxnId(expanded ? null : tx._id)}
                  className="text-xs font-medium underline cursor-pointer"
                  style={{ color: 'var(--token-semantic-colors-accent)' }}
                >
                  {expanded
                    ? 'Hide linked'
                    : `${linkedCount} linked ${linkedCount === 1 ? 'expense' : 'expenses'}`}
                </button>
              </div>
            </div>
          </div>

          <Typography variant="h3" weight="bold" color="textPrimary" className="shrink-0 tabular-nums">
            {formatCurrency(tx.amountBase, baseCurrency)}
          </Typography>
        </div>

        {status === 'initiated' && tx.claimedAmountBase !== undefined ? (
          <Typography variant="caption" color="textSecondary">
            Awaiting confirmation of {formatCurrency(tx.claimedAmountBase, baseCurrency)}
          </Typography>
        ) : null}
        {tx.disputeReason ? (
          <Typography variant="caption" color="danger">
            Disputed: {tx.disputeReason}
          </Typography>
        ) : tx.rejectionReason ? (
          <Typography variant="caption" color="warning">
            Last rejection: {tx.rejectionReason}
          </Typography>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2.5" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
          {renderTransferActions(tx, role)}
        </div>

        {expanded ? (
          <div
            className="space-y-1.5 rounded-xl border p-2.5"
            style={{
              borderColor: 'var(--token-semantic-colors-border-subtle)',
              backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
            }}
          >
            {breakdown.length === 0 ? (
              <Typography variant="caption" color="textSecondary">
                {tx.explanation || 'Computed from net multi-expense group balance.'}
              </Typography>
            ) : (
              breakdown.map((exp) => (
                <button
                  key={exp._id || exp.id}
                  type="button"
                  onClick={() => router.push(`/expenses/${exp._id || exp.id}`)}
                  className="flex w-full items-center justify-between gap-2 text-left text-xs hover:opacity-80 cursor-pointer"
                >
                  <span className="truncate font-medium" style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                    {exp.title || exp.description || 'Expense'}
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                    {formatCurrency(exp.amountBase ?? exp.amount ?? 0, baseCurrency)}
                  </span>
                </button>
              ))
            )}
          </div>
        ) : null}
      </Card>
    );
  };

  const targetedTransfer=reviewTransferId?transactions.find(tx=>tx._id===reviewTransferId):undefined;
  const targetedReview=targetedTransfer?currentPayerReview(targetedTransfer,'settle'):null;
  const upiCurrent=upiReview?transactions.find(tx=>tx._id===upiReview.transactionId):undefined;
  const upiLinkStillReviewed=Boolean(upiReview&&upiCurrent&&!isError&&samePayerReview(upiReview,reviewPayerTransfer(upiCurrent,currentUids,tripId,settlementRecord,'payment-link')));
  return (
    <div className="w-full space-y-4">
      {reviewTransferId ? <Card padding="md">
        <Typography variant="bodySm" weight="semibold">Review the current transfer</Typography>
        {targetedTransfer&&targetedReview ? <>
          <Typography variant="caption" color="textSecondary">{targetedTransfer.toName || 'Recipient'} · {formatReviewedPayerAmount(targetedReview)}</Typography>
          <Button size="sm" variant="outline" onClick={()=>handleMarkSent(targetedTransfer)}>Review payment report</Button>
        </> : <Typography variant="caption" color="textSecondary">The notice does not establish a current reportable transfer. Review the latest balances before acting.</Typography>}
      </Card>:null}
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => router.push(`/trips/${tripId}`)}
            leftIcon={<AppIcon name="arrow-left" size={16} />}
          >
            Trip
          </Button>
          <div className="min-w-0">
            <Typography variant="h2" weight="bold" color="textPrimary" truncate>
              {trip?.title ? `${trip.title} · Settle Up` : 'Trip Settlement'}
            </Typography>
            <Typography variant="caption" color="textSecondary">
              Minimum-cash-flow transfers · participant-verified claims &amp; immutable confirmed history.
            </Typography>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            isLoading={isExporting}
            onClick={() => void handleExport('csv')}
            leftIcon={<AppIcon name="download" size={14} />}
          >
            CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            isLoading={isExporting}
            onClick={() => void handleExport('json')}
            leftIcon={<AppIcon name="download" size={14} />}
          >
            JSON
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowHistory(true)}
            leftIcon={<AppIcon name="clock" size={14} />}
          >
            History
          </Button>
          <Button
            variant="outline"
            size="sm"
            isLoading={isCalculating}
            onClick={handleCalculate}
            leftIcon={<AppIcon name="refresh-cw" size={14} />}
          >
            Recalculate
          </Button>
          {selectedTxnIds.length > 0 ? (
            <Button
              variant="secondary"
              size="sm"
              isLoading={isSettlingSelected}
              onClick={handleSettleSelected}
            >
              Settle Selected ({selectedTxnIds.length})
            </Button>
          ) : null}
          {activeYouPay.some((t) => reviewedSettlementStatus(t.status) === 'pending') ? (
            <Button
              variant="primary"
              size="sm"
              isLoading={isSettlingAll}
              onClick={handleSettleAll}
            >
              Settle All Owed
            </Button>
          ) : null}
        </div>
      </div>

      {balancesUpdating || balancesStale ? (
        <Typography variant="caption" color="textSecondary" role="status">
          {balancesUpdating ? 'Updating balances. These are the last available values.' : 'Balances need recalculation. These are the last available values.'}
        </Typography>
      ) : null}
      {/* Compact KPI Bento + Group Standings Strip */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        <Card variant="outlined" padding="md" className="flex flex-col justify-between gap-3 lg:col-span-7">
          <div className="grid grid-cols-3 gap-3 tabular-nums">
            <div>
              <Typography variant="overline" color="textTertiary">
                You Pay
              </Typography>
              <p
                className="mt-0.5 text-lg font-bold sm:text-xl"
                style={{ color: 'var(--token-semantic-colors-negative)' }}
              >
                {statusCoverageVerified ? formatCurrency(totalYouPay, baseCurrency) : 'Unavailable'}
              </p>
            </div>
            <div>
              <Typography variant="overline" color="textTertiary">
                You Receive
              </Typography>
              <p
                className="mt-0.5 text-lg font-bold sm:text-xl"
                style={{ color: 'var(--token-semantic-colors-positive)' }}
              >
                {statusCoverageVerified ? formatCurrency(totalYouReceive, baseCurrency) : 'Unavailable'}
              </p>
            </div>
            <div>
              <Typography variant="overline" color="textTertiary">
                Net Balance
              </Typography>
              <p
                className="mt-0.5 text-lg font-bold sm:text-xl"
                style={{
                  color:
                    netBalance >= 0
                      ? 'var(--token-semantic-colors-positive)'
                      : 'var(--token-semantic-colors-negative)',
                }}
              >
                {statusCoverageVerified ? `${netBalance >= 0 ? '+' : '−'}${formatCurrency(Math.abs(netBalance), baseCurrency)}` : 'Unavailable'}
              </p>
            </div>
          </div>

          <div
            className="flex flex-wrap items-center justify-between gap-2 border-t pt-2.5"
            style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
          >
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant={snapshotCounts.isFullySettled ? 'success' : 'info'}
                size="sm"
                label={!statusCoverageVerified ? 'Status unavailable' : snapshotCounts.total === 0 ? 'No transfers' : snapshotCounts.isFullySettled ? 'Fully settled' : 'In progress'}
              />
              <Typography variant="caption" color="textSecondary">
                Confirmed {snapshotCounts.confirmed}/{snapshotCounts.total} · Pending{' '}
                {snapshotCounts.pending} · Awaiting {snapshotCounts.initiated} · Disputed{' '}
                {snapshotCounts.disputed} · Rejected {snapshotCounts.rejected} · Outstanding {statusCoverageVerified ? snapshotCounts.outstanding : 'Unavailable'}
                {!statusCoverageVerified ? ` · Unknown ${snapshotCounts.unknown}` : ''}
              </Typography>
            </div>
            {typeof settlementSummary?.totalSpent === 'number' ? (
              <Typography variant="caption" weight="semibold" color="textPrimary" className="tabular-nums">
                Trip spend: {formatCurrency(settlementSummary.totalSpent, baseCurrency)}
              </Typography>
            ) : null}
          </div>
        </Card>

        <Card variant="outlined" padding="md" className="flex flex-col justify-between gap-2.5 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <Typography variant="overline" color="textTertiary">
              Group Standings ({transactions.length} transfers)
            </Typography>
          </div>
          {!statusCoverageVerified ? (
            <Typography variant="caption" color="textSecondary">Group balances unavailable until all transfer statuses are verified.</Typography>
          ) : groupStandings.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {groupStandings.map((member) => (
                <Badge
                  key={member.name}
                  variant={member.net >= 0 ? 'success' : 'danger'}
                  size="sm"
                  label={`${member.name}: ${member.net >= 0 ? '+' : '−'}${formatCurrency(Math.abs(member.net), baseCurrency)}`}
                />
              ))}
            </div>
          ) : (
            <Typography variant="caption" color="textSecondary">
              {snapshotCounts.isFullySettled
                ? 'All group members are balanced cleanly.'
                : 'No active open balances in the group.'}
            </Typography>
          )}
        </Card>
      </div>

      {/* Filter & Card/Table View Bar */}
      {transactions.length > 0 ? (
        <Card
          variant="outlined"
          padding="sm"
          className="flex flex-wrap items-center justify-between gap-3"
        >
          <ScrollableTabs<SettlementFilter>
            tabs={[
              { key: 'all', label: `All (${transactions.length})` },
              { key: 'you_owe', label: `You Owe (${activeYouPay.length})` },
              { key: 'to_receive', label: `Receive (${activeYouReceive.length})` },
              { key: 'awaiting', label: `Awaiting (${awaitingConfirmCount})` },
              { key: 'completed', label: `Completed (${completedCount})` },
            ]}
            activeKey={filter}
            onChange={setFilter}
            size="sm"
            ariaLabel="Filter settlement transfers"
          />
          <ViewModeToggle value={viewMode} onChange={setViewMode} />
        </Card>
      ) : null}

      {/* Main Content */}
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
      ) : filteredTransactions.length === 0 ? (
        <Card variant="outlined" padding="lg">
          <EmptyState
            icon="filter"
            title="No transfers in this filter"
            description="Switch filters above to view other settlement transfers."
            actionLabel="Show All"
            onAction={() => setFilter('all')}
          />
        </Card>
      ) : viewMode === 'table' ? (
        <Card variant="outlined" padding="none" className="w-full overflow-hidden">
          <Table containerClassName="border-0 rounded-none overflow-x-auto">
            <TableHeader className="sticky top-0 z-10">
              <TableRow>
                <TableHead className="w-10">
                  <span className="sr-only">Select</span>
                </TableHead>
                <TableHead>Transfer</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Linked Expenses</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredTransactions.map((tx) => {
                const role = getRoleForTxn(tx);
                const status = reviewedSettlementStatus(tx.status);
                const fromName = tx.fromName || 'Debtor';
                const toName = tx.toName || 'Recipient';
                const breakdown = getBreakdownExpenses(tx);
                const linkedCount =
                  breakdown.length > 0
                    ? breakdown.length
                    : Array.isArray(tx.settledExpenseIds)
                      ? tx.settledExpenseIds.length
                      : 0;

                return (
                  <TableRow key={tx._id}>
                    <TableCell>
                      {role === 'payer' && status === 'pending' ? (
                        <input
                          type="checkbox"
                          aria-label={`Select transfer to ${toName}`}
                          checked={selectedTxnIds.includes(tx._id)}
                          onChange={() => toggleSelectTxn(tx._id)}
                          className="h-4 w-4 accent-current"
                        />
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2.5">
                        <span
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold"
                          style={{
                            backgroundColor: 'var(--token-semantic-colors-accent-soft)',
                            color: 'var(--token-semantic-colors-accent)',
                          }}
                        >
                          {getInitials(role === 'payer' ? toName : fromName)}
                        </span>
                        <div className="min-w-0">
                          <Typography variant="bodySm" weight="semibold" color="textPrimary">
                            {fromName} → {toName}
                          </Typography>
                          <Typography variant="caption" color="textTertiary">
                            {role === 'payer'
                              ? 'You pay'
                              : role === 'receiver'
                                ? 'Paid to you'
                                : 'Group transfer'}
                          </Typography>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={statusBadgeVariant(status)}
                        size="sm"
                        label={formatStatusLabel(status, role)}
                      />
                      {status === 'initiated' && tx.claimedAmountBase !== undefined ? (
                        <Typography variant="caption" color="textSecondary">
                          Awaiting confirmation of {formatCurrency(tx.claimedAmountBase, baseCurrency)}
                        </Typography>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <button
                        type="button"
                        onClick={() => setBreakdownModalTxn(tx)}
                        className="text-xs font-semibold underline cursor-pointer"
                        style={{ color: 'var(--token-semantic-colors-accent)' }}
                      >
                        {linkedCount} linked {linkedCount === 1 ? 'expense' : 'expenses'}
                      </button>
                    </TableCell>
                    <TableCell className="text-right font-bold tabular-nums">
                      {formatCurrency(tx.amountBase, baseCurrency)}
                    </TableCell>
                    <TableCell className="text-right">
                      {renderTransferActions(tx, role, true)}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {filteredTransactions.map((t) => renderTransferCard(t, getRoleForTxn(t)))}
        </div>
      )}

      {/* Linked Expenses Breakdown Modal */}
      <Modal
        isOpen={Boolean(breakdownModalTxn)}
        onClose={() => setBreakdownModalTxn(null)}
        title={
          breakdownModalTxn
            ? `${breakdownModalTxn.fromName || 'Debtor'} → ${breakdownModalTxn.toName || 'Recipient'}`
            : 'Linked Expenses'
        }
        description="Expenses contributing to this settlement transfer."
        size="md"
      >
        {breakdownModalTxn ? (
          <div className="space-y-3">
            {(() => {
              const items = getBreakdownExpenses(breakdownModalTxn);
              if (items.length === 0) {
                return (
                  <Typography variant="bodySm" color="textSecondary">
                    Computed from net multi-expense balances across trip members.
                  </Typography>
                );
              }
              return items.map((exp) => (
                <Card
                  key={exp._id || exp.id}
                  variant="outlined"
                  padding="sm"
                  className="flex items-center justify-between gap-3 cursor-pointer hover:bg-surface-muted"
                  onClick={() => {
                    setBreakdownModalTxn(null);
                    router.push(`/expenses/${exp._id || exp.id}`);
                  }}
                >
                  <div className="min-w-0">
                    <Typography variant="bodySm" weight="semibold" color="textPrimary" truncate>
                      {exp.title || exp.description || 'Expense'}
                    </Typography>
                    <Typography variant="caption" color="textSecondary">
                      {exp.date ? formatDate(exp.date) : 'No date'} · {exp.category || 'other'}
                    </Typography>
                  </div>
                  <Typography variant="bodySm" weight="bold" color="textPrimary" className="shrink-0 tabular-nums">
                    {formatCurrency(exp.amountBase ?? exp.amount ?? 0, baseCurrency)}
                  </Typography>
                </Card>
              ));
            })()}
          </div>
        ) : null}
      </Modal>

      {/* Offline Payment Claim Confirmation Modal */}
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
                  {payerClaimReview?formatReviewedPayerAmount(payerClaimReview):'Amount unavailable'}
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
              label={`Payment amount (${payerClaimReview?.currency || baseCurrency})`}
              placeholder="Leave blank for the full balance"
              inputMode="decimal"
              value={claimAmount}
              onChangeText={setClaimAmount}
            />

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
              <Button variant="primary" isLoading={isSettlingSingle||payerPreparing} onClick={()=>void handleConfirmSendClaim()}>
                Send payment claim
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* UPI Deep Link Modal */}
      <Modal
        isOpen={Boolean(upiModalLink&&upiLinkStillReviewed)}
        onClose={() => setUpiModalLink(null)}
        title="Open UPI Payment"
        description="Opening or closing this link does not record a payment. After paying outside Wakeru, return and select Mark Paid to report it for confirmation."
      >
        <div className="space-y-4">
          <Typography variant="caption" color="textSecondary" className="break-all">
            {upiModalLink}
          </Typography>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setUpiModalLink(null)}>
              Close
            </Button>
            {upiModalLink&&upiLinkStillReviewed&&!isFetching ? (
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
            ) : null}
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
        description="Provide a reason so participants can review this transfer."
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
        ) : historyError ? (
          <div className="space-y-3">
            <p role="alert">Could not load settlement history.</p>
            <Button variant="outline" onClick={() => retryHistory()}>Retry</Button>
          </div>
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
              const fromLabel =
                entry.fromName ||
                entry.metadata?.fromName ||
                linkedTx?.fromName ||
                entry.actorName ||
                'Member';
              const toLabel =
                entry.toName ||
                linkedTx?.toName ||
                entry.metadata?.toName ||
                'Member';
              const displayAmount = Number(
                entry.amount ?? entry.amountBase ?? linkedTx?.amountBase ?? 0,
              );
              const timestamp = entry.timestamp || entry.createdAt;
              const isLegacy = Boolean(entry.isLegacyPreserved || entry.metadata?.isLegacyPreserved);
              const detailNote =
                entry.notes || entry.metadata?.notes || entry.metadata?.reason;

              return (
                <div
                  key={entry._id || `${entry.action || 'evt'}-${idx}`}
                  className="rounded-xl border p-3"
                  style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Typography variant="body" weight="semibold" color="textPrimary">
                        {fromLabel} → {toLabel}
                      </Typography>
                      {isLegacy ? (
                        <Badge variant="neutral" size="sm" label="Legacy preserved" />
                      ) : null}
                    </div>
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
