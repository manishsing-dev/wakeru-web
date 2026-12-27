import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { ledgerApi } from '@/api/ledger';
import { settlementsApi } from '@/api/settlements';
import { showToast } from '@/stores/toast.store';
import { queryKeys } from './queryKeys';
import { confirmsReviewedReversal, type ReversalReview } from '@/lib/settlementClaimReview';
import { confirmsPayerReport, type PayerReview, type PayerReportBody } from '@/lib/settlementPayerReview';
import { getActiveQueryScope, type QueryScope } from '@/lib/queryScope';
import { applyCommittedClaimWithdrawal, sameClaimScope } from '@/lib/settlementClaimNotifications';

interface SettlementNotificationMeta {
  notificationStatus?: string;
}

function invalidateTripSettlementQueries(
  queryClient: ReturnType<typeof useQueryClient>,
  tripId: string,
  includeExpenseSync = false,
): void {
  void queryClient.invalidateQueries({
    queryKey: queryKeys.settlements.detail(tripId),
  });
  void queryClient.invalidateQueries({
    queryKey: queryKeys.settlements.summary(tripId),
  });
  void queryClient.invalidateQueries({
    queryKey: queryKeys.settlements.history(tripId),
  });
  void queryClient.invalidateQueries({
    queryKey: queryKeys.settlements.mine,
  });
  void queryClient.invalidateQueries({ queryKey: ['settlements'] });
  void queryClient.invalidateQueries({ queryKey: ['ledger'] });
  void queryClient.invalidateQueries({ queryKey: ['notifications'] });
  void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  void queryClient.invalidateQueries({ queryKey: ['friends'] });

  if (includeExpenseSync) {
    void queryClient.invalidateQueries({
      queryKey: queryKeys.expenses.byTrip(tripId),
    });
    void queryClient.invalidateQueries({
      queryKey: queryKeys.trips.summary(tripId),
    });
    void queryClient.invalidateQueries({
      queryKey: queryKeys.trips.detail(tripId),
    });
  }
}

export function useSettlement(
  tripId: string,
  options?: { enabled?: boolean; refetchInterval?: number | false },
) {
  return useQuery({
    queryKey: queryKeys.settlements.detail(tripId),
    queryFn: async () => {
      const response = await settlementsApi.getSettlement(tripId);
      return response.data;
    },
    enabled: Boolean(tripId) && (options?.enabled ?? true),
    staleTime: 25_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: true,
    refetchInterval: options?.refetchInterval ?? false,
    // A different trip must never inherit the previous trip’s balances.

  });
}

export function useCalculateSettlement() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (tripId: string) => {
      if (!tripId) throw new Error('Trip ID is required');
      const response = await settlementsApi.calculateSettlement(tripId);
      return response.data?.settlement;
    },
    onSuccess: (_res, tripId) => {
      invalidateTripSettlementQueries(queryClient, tripId);
    },
  });
}

/** Fetching an external payment link never creates a payment claim. */
export function useGetPaymentLink() {
  return useMutation({
    mutationFn: async ({ tripId, transactionId }: {tripId: string; transactionId: string}) => {
      const response = await settlementsApi.getPaymentLink(tripId, transactionId);
      return response.data;
    },
  });
}

export function useConfirmPayment() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      tripId,
      transactionId,
    }: {
      tripId: string;
      transactionId: string;
    }) => {
      const response = await settlementsApi.confirmPayment(
        tripId,
        transactionId,
      );
      return response.data as typeof response.data & SettlementNotificationMeta;
    },
    onSuccess: (data, { tripId }) => {
      invalidateTripSettlementQueries(queryClient, tripId, true);
      showToast.success(
        'Payment Confirmed! 🎉',
        'Payment receipt recorded.',
      );
      if (data?.notificationStatus === 'FAILED') {
        showToast.info(
          'Notification Queued',
          'Payment is recorded. Recipient notification will sync shortly.',
        );
      }
    },
    onError: (err) => {
      showToast.fromError(err, 'Confirmation Failed');
    },
  });
}

export function useConfirmTransaction() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      tripId,
      transactionId,
      notes,
      claimId,
    }: {
      tripId: string;
      transactionId: string;
      notes?: string;
      claimId?: string;
    }) => {
      const response = await settlementsApi.confirmTransaction(
        tripId,
        transactionId,
        notes,
        claimId,
      );
      return response.data as typeof response.data & SettlementNotificationMeta;
    },
    onSuccess: (data, { tripId }) => {
      invalidateTripSettlementQueries(queryClient, tripId, true);
      showToast.success(
        'Payment Confirmed! 🎉',
        'Payment receipt recorded.',
      );
      if (data?.notificationStatus === 'FAILED') {
        showToast.info(
          'Notification Queued',
          'Payment is recorded. Recipient notification will sync shortly.',
        );
      }
    },
    onError: (err) => {
      showToast.fromError(err, 'Confirmation Failed');
    },
  });
}

export function useSettleAll() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ tripId }: { tripId: string }) => {
      const response = await settlementsApi.settleAll(tripId);
      return response.data as typeof response.data & SettlementNotificationMeta;
    },
    onSuccess: (data, { tripId }) => {
      invalidateTripSettlementQueries(queryClient, tripId);
      showToast.success(
        'Transfers Marked as Sent 💸',
        'Recipients notified to confirm receipt.',
      );
      if (data?.notificationStatus === 'FAILED') {
        showToast.info(
          'Notification Pending',
          'Payments initiated. Notification delivery will retry.',
        );
      }
    },
    onError: (err) => {
      showToast.fromError(err, 'Action Failed');
    },
  });
}

export function useSettleSelected() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      tripId,
      transactionIds,
    }: {
      tripId: string;
      transactionIds: string[];
    }) => {
      const response = await settlementsApi.settleSelected(
        tripId,
        transactionIds,
      );
      return response.data as typeof response.data & SettlementNotificationMeta;
    },
    onSuccess: (data, { tripId }) => {
      invalidateTripSettlementQueries(queryClient, tripId);
      showToast.success('Payments Marked as Sent 💸', 'Selected payments updated.');
      if (data?.notificationStatus === 'FAILED') {
        showToast.info(
          'Notification Pending',
          'Payments initiated. Notification delivery will retry.',
        );
      }
    },
    onError: (err) => {
      showToast.fromError(err, 'Action Failed');
    },
  });
}

type ReviewedPayerInput = {review:PayerReview;scope:QueryScope;body:PayerReportBody;idempotencyKey:string};
function useReviewedPayerReport(action:'settle'|'retry') {
  const queryClient=useQueryClient();
  return useMutation({
    mutationFn: async ({review,scope,body,idempotencyKey}:ReviewedPayerInput) => {
      if(!sameClaimScope(scope,getActiveQueryScope())||body.claimId!==review.claimId||body.version!==review.version)
        throw new Error('Review the current account and transfer before submitting.');
      const response=action==='settle'
        ? await settlementsApi.settleSingle(review.tripId,review.transactionId,body,idempotencyKey)
        : await settlementsApi.retryPayment(review.tripId,review.transactionId,{claimId:body.claimId,version:body.version},idempotencyKey);
      if(!confirmsPayerReport(response.data,review,body,action))
        throw new Error('Payment report outcome not confirmed. Review the latest transfer before retrying.');
      return response.data;
    },
    onSuccess: (data,{review,scope}) => {
      if(!sameClaimScope(scope,getActiveQueryScope()))return;
      invalidateTripSettlementQueries(queryClient,review.tripId,true);
      showToast.success('Payment report recorded','Wait for the recipient to confirm receipt. No money was moved by Wakeru.');
      if(data&&'notificationStatus' in data&&data.notificationStatus==='FAILED')
        showToast.info('Notification Pending','The report was recorded. Notification delivery will retry.');
    },
    onError: (_err,{review,scope}) => {
      if(!sameClaimScope(scope,getActiveQueryScope()))return;
      invalidateTripSettlementQueries(queryClient,review.tripId,true);
      showToast.error('Payment report not confirmed','Review the refreshed transfer before retrying. Do not send another payment.');
    },
  });
}
export function useSettleSingle(){ return useReviewedPayerReport('settle'); }

export function useRejectPayment() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      tripId,
      transactionId,
      reason,
      claimId,
    }: {
      tripId: string;
      transactionId: string;
      reason: string;
      claimId?: string;
    }) => {
      const response = await settlementsApi.rejectPayment(
        tripId,
        transactionId,
        reason,
        claimId,
      );
      return response.data;
    },
    onSuccess: (_res, { tripId }) => {
      invalidateTripSettlementQueries(queryClient, tripId);
      showToast.info('Payment Rejected', 'Payer notified to retry transfer.');
    },
    onError: (err) => {
      showToast.fromError(err, 'Reject Failed');
    },
  });
}

export function useRevertPayment() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({review,scope,idempotencyKey,reason}:{review:ReversalReview;scope:QueryScope;idempotencyKey:string;reason?:string})=>{
      if(!sameClaimScope(scope,getActiveQueryScope()))throw new Error('Review the active account before withdrawing a claim.');
      const response=await settlementsApi.revertPayment(review.tripId,review.transactionId,{claimId:review.claimId,version:review.version,...(reason?{reason}:{})},idempotencyKey);
      if(!response.data||!confirmsReviewedReversal(response.data,review))throw new Error('Withdrawal outcome not confirmed. Refresh and review the latest transaction before retrying.');
      return response.data;
    },
    onSuccess: async (res, {review,scope}) => {
      if(!sameClaimScope(scope,getActiveQueryScope()))return;
      if(res.closedClaimId!==null)await applyCommittedClaimWithdrawal(queryClient,scope,{accountId:scope.userId,tripId:review.tripId,transactionId:review.transactionId,claimId:res.closedClaimId});
      if(!sameClaimScope(scope,getActiveQueryScope()))return;
      invalidateTripSettlementQueries(queryClient, review.tripId, true);
      void queryClient.invalidateQueries({ queryKey: ['balances'] });
      void queryClient.invalidateQueries({ queryKey: ['friends'] });
      showToast.info(res.closedClaimId!==null?'Claim withdrawn':'Transfer reset','The reviewed transaction returned to pending.');
    },
    onError: (_err, {review,scope}) => {
      if(!sameClaimScope(scope,getActiveQueryScope()))return;
      // Even a failed transport may have committed; never infer which claim
      // closed, or display a false terminal state. Refresh authoritative data.
      invalidateTripSettlementQueries(queryClient,review.tripId,true);
      showToast.error('Withdrawal not confirmed','The claim may have changed. Review the refreshed transaction before retrying.');
    },
  });
}

export function useRemindPayer() {
  return useMutation({
    mutationFn: async ({
      tripId,
      transactionId,
    }: {
      tripId: string;
      transactionId: string;
    }) => {
      const response = await settlementsApi.remindPayer(tripId, transactionId);
      return response.data;
    },
    onSuccess: () => {
      showToast.success(
        'Reminder Sent! 🔔',
        'A gentle reminder was sent to the payer.',
      );
    },
    onError: (err) => {
      showToast.fromError(err, 'Reminder Failed');
    },
  });
}

export function useDisputePayment() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      tripId,
      transactionId,
      reason,
    }: {
      tripId: string;
      transactionId: string;
      reason: string;
    }) => {
      const response = await settlementsApi.disputePayment(
        tripId,
        transactionId,
        reason,
      );
      return response.data?.settlement;
    },
    onSuccess: (_res, { tripId }) => {
      invalidateTripSettlementQueries(queryClient, tripId);
      showToast.warning(
        'Dispute Flagged ⚠️',
        'Flagged for review by the trip admin.',
      );
    },
    onError: (err) => {
      showToast.fromError(err, 'Dispute Failed');
    },
  });
}

export function useSettlementHistory(
  tripId: string,
  options?: { enabled?: boolean },
) {
  return useQuery({
    queryKey: queryKeys.settlements.history(tripId),
    queryFn: async () => {
      const response = await settlementsApi.getSettlementHistory(tripId);
      const data = response?.data as
        | Array<Record<string, unknown>>
        | { data?: Array<Record<string, unknown>>; history?: Array<Record<string, unknown>> }
        | undefined;
      if (Array.isArray(data)) return data;
      if (Array.isArray(data?.data)) return data.data;
      if (Array.isArray(data?.history)) return data.history;
      return [];
    },
    enabled: (options?.enabled ?? true) && Boolean(tripId),
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  });
}

export function useMySettlements(options?: { refetchInterval?: number | false }) {
  return useQuery({
    queryKey: queryKeys.settlements.mine,
    queryFn: async () => {
      const response = await settlementsApi.getMySettlements();
      return response.data;
    },
    staleTime: 25_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: true,
    refetchInterval: options?.refetchInterval ?? false,
    placeholderData: keepPreviousData,
  });
}

export function useSettlementSummary(
  tripId: string,
  options?: { refetchInterval?: number | false },
) {
  return useQuery({
    queryKey: queryKeys.settlements.summary(tripId),
    queryFn: async () => {
      const response = await settlementsApi.getSummary(tripId);
      return response.data;
    },
    enabled: Boolean(tripId),
    staleTime: 25_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: true,
    refetchInterval: options?.refetchInterval ?? false,
    placeholderData: keepPreviousData,
  });
}

export function useRetryPayment(){ return useReviewedPayerReport('retry'); }

export function useExportSettlement() {
  return useMutation({
    mutationFn: async ({
      tripId,
      format,
    }: {
      tripId: string;
      format: 'json' | 'csv';
    }) => {
      return settlementsApi.exportSettlement(tripId, format);
    },
    onError: (err) => {
      showToast.fromError(err, 'Export Settlement Failed');
    },
  });
}

export function useLedgerBalances(tripId?: string) {
  return useQuery({
    queryKey: queryKeys.ledger.balances(tripId),
    queryFn: async () => {
      const response = await ledgerApi.getBalances(tripId);
      return response.data ?? null;
    },
    staleTime: 25_000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  });
}

export function useLedgerBreakdown() {
  return useQuery({
    queryKey: queryKeys.ledger.breakdown(),
    queryFn: async () => {
      const response = await ledgerApi.getBreakdown();
      return response.data ?? null;
    },
    staleTime: 25_000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  });
}
