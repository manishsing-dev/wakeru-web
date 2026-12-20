import { useMemo, useState } from 'react';
import type { IExpense } from '@/types/expense.types';
import type { ITripMember } from '@/types/trip.types';
import type { ExpenseSplitMethod as SplitMethod } from './expenseFormValidation';

function normalizeSplitMethod(value?: string): SplitMethod {
  const lower = (value || '').toLowerCase();
  if (
    lower === 'equal' ||
    lower === 'percentage' ||
    lower === 'exact' ||
    lower === 'shares' ||
    lower === 'personal'
  ) {
    return lower;
  }
  return 'equal';
}

export function useExpenseSplitDraft(activeMembers: ITripMember[], expenseToEdit?: IExpense) {
  const [splitMethod, setSplitMethod] = useState<SplitMethod>(() =>
    normalizeSplitMethod(expenseToEdit?.splitMethod),
  );

  // `null` auto-selects all active members so late-hydrating trip rosters stay selected
  const [equalMemberIdsState, setEqualMemberIdsState] = useState<string[] | null>(() => {
    if (expenseToEdit?.splitMethod === 'equal' && expenseToEdit.splits?.length) {
      return expenseToEdit.splits.map((s) => s.userId);
    }
    return null;
  });

  const equalMemberIds = useMemo<string[]>(() => {
    if (equalMemberIdsState === null) {
      return activeMembers.map((m) => m.userId);
    }
    return equalMemberIdsState;
  }, [equalMemberIdsState, activeMembers]);

  const [percentageByMemberState, setPercentageByMember] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    const existing = new Map(
      (expenseToEdit?.splits || []).map((s) => [s.userId, s.percentage]),
    );
    const evenPct =
      activeMembers.length > 0 ? (100 / activeMembers.length).toFixed(2) : '0';
    activeMembers.forEach((m) => {
      const val = existing.get(m.userId);
      map[m.userId] = val !== undefined ? String(val) : expenseToEdit ? '0' : evenPct;
    });
    return map;
  });

  const [exactByMemberState, setExactByMember] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    const existing = new Map(
      (expenseToEdit?.splits || []).map((s) => [s.userId, s.amountLocal]),
    );
    activeMembers.forEach((m) => {
      const val = existing.get(m.userId);
      map[m.userId] = val !== undefined ? String(val) : '0';
    });
    return map;
  });

  const [sharesByMemberState, setSharesByMember] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    const existing = new Map(
      (expenseToEdit?.splits || []).map((s) => [s.userId, s.shares]),
    );
    activeMembers.forEach((m) => {
      const val = existing.get(m.userId);
      map[m.userId] = val !== undefined ? String(val) : '1';
    });
    return map;
  });

  const percentageByMember = useMemo<Record<string, string>>(() => {
    if (
      activeMembers.length === 0 ||
      activeMembers.every((m) =>
        Object.prototype.hasOwnProperty.call(percentageByMemberState, m.userId),
      )
    ) {
      return percentageByMemberState;
    }
    const evenPct = (100 / activeMembers.length).toFixed(2);
    const next = { ...percentageByMemberState };
    activeMembers.forEach((m) => {
      if (!Object.prototype.hasOwnProperty.call(next, m.userId)) {
        next[m.userId] = expenseToEdit ? '0' : evenPct;
      }
    });
    return next;
  }, [activeMembers, expenseToEdit, percentageByMemberState]);

  const exactByMember = useMemo<Record<string, string>>(() => {
    if (
      activeMembers.length === 0 ||
      activeMembers.every((m) =>
        Object.prototype.hasOwnProperty.call(exactByMemberState, m.userId),
      )
    ) {
      return exactByMemberState;
    }
    const next = { ...exactByMemberState };
    activeMembers.forEach((m) => {
      if (!Object.prototype.hasOwnProperty.call(next, m.userId)) {
        next[m.userId] = '0';
      }
    });
    return next;
  }, [activeMembers, exactByMemberState]);

  const sharesByMember = useMemo<Record<string, string>>(() => {
    if (
      activeMembers.length === 0 ||
      activeMembers.every((m) =>
        Object.prototype.hasOwnProperty.call(sharesByMemberState, m.userId),
      )
    ) {
      return sharesByMemberState;
    }
    const next = { ...sharesByMemberState };
    activeMembers.forEach((m) => {
      if (!Object.prototype.hasOwnProperty.call(next, m.userId)) {
        next[m.userId] = '1';
      }
    });
    return next;
  }, [activeMembers, sharesByMemberState]);

  return {
    splitMethod, setSplitMethod, equalMemberIds, setEqualMemberIdsState,
    percentageByMember, setPercentageByMember, exactByMember, setExactByMember,
    sharesByMember, setSharesByMember,
  };
}
