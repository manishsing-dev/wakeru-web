import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getActiveQueryScope } from '@/lib/queryScope';
import { useCreateExpense, useUpdateExpense } from '@/hooks/useExpenses';
import { showToast } from '@/stores/toast.store';
import type { IExpense } from '@/types/expense.types';
import { isPaymentClaimConflict } from './expenseSaveError';
import { isExpectedStopRate, isExpenseRateReviewConflict, type ReviewedDestinationRate } from './expenseRateReview';

export function useExpenseSave(owner: string | undefined, selectedTripId: string, expenseToEdit?: IExpense) {
  const router = useRouter();
  const [saveError, setSaveError] = useState('');
  const [paymentClaimConflict, setPaymentClaimConflict] = useState(false);
  const [rateConflict, setRateConflict] = useState<ReviewedDestinationRate | null>(null);
  const pendingCreate = useRef<{ fingerprint: string; key: string } | null>(null);
  const { mutate: createExpense, isPending: isCreating } = useCreateExpense();
  const { mutate: updateExpense, isPending: isUpdating } = useUpdateExpense();

  const isSubmitting = isCreating || isUpdating;
  function save(effectiveStopId: string, payload: Record<string, unknown>) {
    if (isSubmitting || rateConflict) return;
    const scope = getActiveQueryScope();
    const sameScope = () => {
      const active = getActiveQueryScope();
      return !!owner && scope.userId===owner && active.userId===scope.userId && active.region===scope.region;
    };
    if (!sameScope()) {
      setSaveError('Sign in to the current account before saving this expense.');
      return;
    }
    if (expenseToEdit?._id) {
      updateExpense(
        {
          expenseId: expenseToEdit._id,
          data: payload,
          tripId: expenseToEdit.tripId || selectedTripId,
          stopId: expenseToEdit.stopId || effectiveStopId,
          requestScope:scope,
        },
        {
          onSuccess: () => {
            if(!sameScope())return;
            showToast.success('Updated', 'Expense updated successfully.');
            router.push(`/expenses/${expenseToEdit._id}`);
          },
          onError: (err: unknown) => {
            if(!sameScope())return;
            const msg = err instanceof Error ? err.message : 'Failed to update expense';
            const conflict = isPaymentClaimConflict(err);
            setPaymentClaimConflict(conflict);
            setSaveError(msg || 'Unable to confirm this edit.');
            showToast.error('Update Failed', msg);
          },
        },
      );
      return;
    }

    if (!effectiveStopId) {
      setSaveError('No trip stop is available. Check the trip or add a stop before saving.');
      return;
    }
    if (!isExpectedStopRate(payload.expectedStopRate)) {
      setSaveError('Review a valid destination exchange rate before creating an expense.');
      return;
    }
    const expectedStopRate=payload.expectedStopRate;
    const createPayload = { stopId: effectiveStopId, ...payload };

    // Reuse the HTTP receipt only for an unchanged submission in this account and trip.
    const fingerprint = JSON.stringify([scope.userId, scope.region, selectedTripId, createPayload]);
    if (pendingCreate.current?.fingerprint !== fingerprint) {
      if (!globalThis.crypto?.randomUUID) {
        setSaveError('Secure saving requires HTTPS or localhost.');
        return;
      }
      pendingCreate.current = { fingerprint, key: crypto.randomUUID() };
    }
    createExpense({ ...createPayload, requestKey: pendingCreate.current.key, requestScope:scope }, {
      onSuccess: () => {
        if(!sameScope())return;
        router.push(`/trips/${selectedTripId}/expenses`);
      },
      onError: (err: unknown) => {
        if(!sameScope())return;
        const msg = err instanceof Error ? err.message : 'Failed to create expense';
        if (isExpenseRateReviewConflict(err)) {
          setRateConflict({stopId:effectiveStopId,proof:expectedStopRate});
        }
        setSaveError(msg || 'Unable to confirm this expense.');
      },
    });
  }
  return {
    save,isSubmitting,saveError,paymentClaimConflict,rateConflict,
    completeRateReview: () => { setRateConflict(null);setSaveError(''); },
    clearSaveError: () => { if(!rateConflict)setSaveError('');setPaymentClaimConflict(false); },
  };

}
