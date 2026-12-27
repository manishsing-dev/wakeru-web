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
  fxRateUnavailable?: boolean;
  splitMethod: ExpenseSplitMethod;
  equalMemberIds: string[];
  totalPercent: number;
  percentageInputsValid?: boolean;
  totalExact: number;
  exactIsValid?: boolean;
  exactDecimals?: number;
  totalShares: number;
  sharesAreValid?: boolean;
}

/** Backend persists Decimal(10,3). Zero is an excluded member, never a sent weight. */
export const MAX_SHARE_WEIGHT = 9_999_999.999;
const SHARE_WEIGHT_SCALE = 1000;
const MAX_SHARE_WEIGHT_MILLI = 9_999_999_999;
export const SHARE_WEIGHT_HELP = 'Enter 0–9,999,999.999 with up to 3 decimal places. Zero excludes a member.';

export function parseShareWeight(value: string): number | null {
  const trimmed = value.trim();
  if (!/^(?:\d+(?:\.\d{0,3})?|\.\d{1,3})$/.test(trimmed)) return null;
  const weight = Number(trimmed);
  return Number.isFinite(weight) && weight >= 0 && weight <= MAX_SHARE_WEIGHT ? weight : null;
}

export function areShareWeightsValid(members: SplitMemberRef[], weights: Record<string, string>): boolean {
  return members.every(member => parseShareWeight(weights[member.userId] ?? '1') !== null);
}

/** Work in scaled integer units for the displayed total and +/- controls. */
export function totalShareWeights(members: SplitMemberRef[], weights: Record<string, string>): number {
  return members.reduce((sum, member) => sum + Math.round((parseShareWeight(weights[member.userId] ?? '1') ?? 0) * SHARE_WEIGHT_SCALE), 0) / SHARE_WEIGHT_SCALE;
}

export function stepShareWeight(value: string, delta: -1 | 1): string | null {
  const weight = parseShareWeight(value);
  if (weight === null) return null;
  const next = Math.max(0, Math.round(weight * SHARE_WEIGHT_SCALE) + delta * SHARE_WEIGHT_SCALE);
  if (next > MAX_SHARE_WEIGHT_MILLI) return null;
  return String(next / SHARE_WEIGHT_SCALE);
}

export function initialShareWeight(memberId: string, expense?: {
  splitMethod?: string;
  splits?: ReadonlyArray<{ userId: string; shares?: number | null }>;
}): string {
  if (expense?.splitMethod?.toLowerCase() !== 'shares') return '1';
  const existing = expense.splits?.find(split => split.userId === memberId);
  // An excluded member must not silently join an existing share allocation.
  if (!existing) return '0';
  return existing.shares == null ? '' : String(existing.shares);
}

/** Empty input remains editable; all populated amounts must be finite percentages. */
export function parsePercentageInput(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed === '') return 0;
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(trimmed)) return null;
  const percentage = Number(trimmed);
  return Number.isFinite(percentage) && percentage >= 0 && percentage <= 100 ? percentage : null;
}

export function arePercentageInputsValid(members: SplitMemberRef[], percentages: Record<string, string>): boolean {
  return members.every(member => parsePercentageInput(percentages[member.userId] ?? '') !== null);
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

  if (input.fxRateUnavailable) {
    blockers.push({step:0,field:'stop',message:'Set a valid local-to-base rate for this destination before saving.'});
  }

  if (input.splitMethod === 'equal' && input.equalMemberIds.length === 0) {
    blockers.push({
      step: 1,
      field: 'split',
      message: 'Select at least one member for an equal split.',
    });
  } else if (
    input.splitMethod === 'percentage' &&
    (input.percentageInputsValid === false || !isPercentageSplitBalanced(input.totalPercent))
  ) {
    blockers.push({
      step: 1,
      field: 'split',
      message: input.percentageInputsValid === false
        ? 'Enter a percentage from 0 to 100 for each member.'
        : `Adjust percentages to total 100% (currently ${input.totalPercent.toFixed(2)}%).`,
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
  } else if (input.splitMethod === 'shares' && (input.sharesAreValid === false || input.totalShares <= 0)) {
    blockers.push({
      step: 1,
      field: 'split',
      message: input.sharesAreValid === false ? SHARE_WEIGHT_HELP : 'Assign a positive share to at least one member before saving.',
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
}) {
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
    if (!arePercentageInputsValid(activeMembers, percentageByMember)) {
      throw new RangeError('Each percentage must be between 0 and 100.');
    }
    return {
      method: 'percentage',
      members: activeMembers
        .map((m) => ({
          userId: m.userId,
          displayName: m.displayName,
          percentage: parsePercentageInput(percentageByMember[m.userId] ?? '') ?? 0,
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
  if (!areShareWeightsValid(activeMembers, sharesByMember)) {
    throw new RangeError(SHARE_WEIGHT_HELP);
  }
  if (totalShareWeights(activeMembers, sharesByMember) <= 0) {
    throw new RangeError('Assign a positive share to at least one member.');
  }
  return {
    method: 'shares',
    members: activeMembers
      .map((m) => ({
        userId: m.userId,
        displayName: m.displayName,
        shares: parseShareWeight(sharesByMember[m.userId] ?? '1') ?? 0,
      }))
      .filter((m) => m.shares > 0),
  };
}
