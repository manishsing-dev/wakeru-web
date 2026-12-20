export type ExpenseSplitMethod =
  | 'equal'
  | 'percentage'
  | 'exact'
  | 'shares'
  | 'personal';

export interface SplitMemberRef {
  userId: string;
  displayName?: string;
}

export interface ExpenseFormBlocker {
  step: 0 | 1;
  field: 'trip' | 'amount' | 'title' | 'stop' | 'split';
  message: string;
}

export interface ExpenseValidationInput {
  selectedTripId: string;
  parsedAmount: number;
  title: string;
  stopsCount: number;
  effectiveStopId: string;
  splitMethod: ExpenseSplitMethod;
  equalMemberIds: string[];
  totalPercent: number;
  totalExact: number;
  exactIsValid?: boolean;
  exactDecimals?: number;
  totalShares: number;
}

export const SPLIT_TOTAL_TOLERANCE = 0.01;

export function isPercentageSplitBalanced(totalPercent: number): boolean {
  return Math.abs(100 - totalPercent) < SPLIT_TOTAL_TOLERANCE;
}

export function isExactSplitBalanced(
  parsedAmount: number,
  totalExact: number,
): boolean {
  return (
    Number.isFinite(parsedAmount) &&
    parsedAmount > 0 &&
    Math.abs(parsedAmount - totalExact) < SPLIT_TOTAL_TOLERANCE
  );
}

/**
 * Evaluates only truly required expense fields (never blocking on optional fields
 * such as geolocation, notes, or tags) so the UI can surface exact blockers.
 */
export function validateExpenseFormState(
  input: ExpenseValidationInput,
): ExpenseFormBlocker[] {
  const blockers: ExpenseFormBlocker[] = [];

  if (!input.selectedTripId) {
    blockers.push({
      step: 0,
      field: 'trip',
      message: 'Select a trip ledger before saving.',
    });
  }

  if (!Number.isFinite(input.parsedAmount) || input.parsedAmount <= 0) {
    blockers.push({
      step: 0,
      field: 'amount',
      message: 'Enter an amount greater than 0.',
    });
  }

  if (!input.title.trim()) {
    blockers.push({
      step: 0,
      field: 'title',
      message: 'Enter an expense name.',
    });
  }

  if (input.stopsCount === 0 || !input.effectiveStopId) {
    blockers.push({
      step: 0,
      field: 'stop',
      message: 'Select a trip stop before saving.',
    });
  }

  if (input.splitMethod === 'equal' && input.equalMemberIds.length === 0) {
    blockers.push({
      step: 1,
      field: 'split',
      message: 'Select at least one member for an equal split.',
    });
  } else if (
    input.splitMethod === 'percentage' &&
    !isPercentageSplitBalanced(input.totalPercent)
  ) {
    blockers.push({
      step: 1,
      field: 'split',
      message: `Adjust percentages to total 100% (currently ${input.totalPercent.toFixed(2)}%).`,
    });
  } else if (
    input.splitMethod === 'exact' &&
    !(input.exactIsValid ?? isExactSplitBalanced(input.parsedAmount, input.totalExact))
  ) {
    blockers.push({
      step: 1,
      field: 'split',
      message: `Adjust exact amounts to match ${input.parsedAmount.toFixed(input.exactDecimals ?? 2)} (currently ${input.totalExact.toFixed(input.exactDecimals ?? 2)}).`,
    });
  } else if (input.splitMethod === 'shares' && input.totalShares <= 0) {
    blockers.push({
      step: 1,
      field: 'split',
      message: 'Assign at least 1 share before saving.',
    });
  }

  return blockers;
}

/**
 * Builds the backend-compatible `split` payload, omitting 0-weight rows for
 * percentage/shares so multi-member trips don't fail positive-share validation.
 */
export function buildExpenseSplitPayload(params: {
  splitMethod: ExpenseSplitMethod;
  equalMemberIds: string[];
  activeMembers: SplitMemberRef[];
  percentageByMember: Record<string, string>;
  exactByMember: Record<string, string>;
  sharesByMember: Record<string, string>;
}): Record<string, unknown> {
  const {
    splitMethod,
    equalMemberIds,
    activeMembers,
    percentageByMember,
    exactByMember,
    sharesByMember,
  } = params;

  if (splitMethod === 'equal') {
    return { method: 'equal', memberIds: equalMemberIds };
  }
  if (splitMethod === 'personal') {
    return { method: 'personal' };
  }
  if (splitMethod === 'percentage') {
    return {
      method: 'percentage',
      members: activeMembers
        .map((m) => ({
          userId: m.userId,
          displayName: m.displayName,
          percentage: Number.parseFloat(percentageByMember[m.userId] || '0') || 0,
        }))
        .filter((m) => m.percentage > 0),
    };
  }
  if (splitMethod === 'exact') {
    return {
      method: 'exact',
      members: activeMembers.map((m) => ({
        userId: m.userId,
        displayName: m.displayName,
        amountLocal: Number.parseFloat(exactByMember[m.userId] || '0') || 0,
      })),
    };
  }
  return {
    method: 'shares',
    members: activeMembers
      .map((m) => ({
        userId: m.userId,
        displayName: m.displayName,
        shares: Math.max(
          0,
          Number.parseInt(sharesByMember[m.userId] || '1', 10) || 0,
        ),
      }))
      .filter((m) => m.shares > 0),
  };
}
