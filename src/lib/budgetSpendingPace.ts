/** Validate the current server's read-only shared-ledger budget guidance. */
const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const integer = (value: unknown): value is string => typeof value === 'string' && /^-?(?:0|[1-9]\d{0,19})$/.test(value) && value !== '-0';
const MINOR_MAX = BigInt('9223372036854775807');
const minor = (value: unknown): value is string => integer(value) && BigInt(value) >= -MINOR_MAX && BigInt(value) <= MINOR_MAX;
const labels = {
  over_budget: 'Plan budget exceeded. Review spending before adding more costs.',
  budget_reached: 'Plan budget reached. No daily allowance remains.',
  near_limit: 'At least 90% of the plan budget is used.',
  high_utilization: 'At least 75% of the plan budget is used.',
  pace_over_budget: 'At the recorded average spending pace, the plan budget may be exceeded.',
} as const;
export type PaceAlertCode = keyof typeof labels;
export type BudgetSpendingPace = { status: 'no_budget' | 'unavailable'; asOfUtcDay: string } |
  { status: 'available'; asOfUtcDay: string; currency: string; exponent: 0 | 2 | 3; phase: 'before' | 'during' | 'after' | 'closed';
    budgetMinor: string; spentMinor: string; remainingMinor: string; remainingDays: number; dailyAllowanceMinor: string | null;
    projectedTotalMinor: string | null; alert: PaceAlertCode | null };
export const paceAlertLabel = (code: PaceAlertCode) => labels[code];
export function parseBudgetSpendingPace(value: unknown, expected: { tripId: string; currency: string; utcDay: string }): BudgetSpendingPace | null {
  if (!isRecord(value) || value.tripId !== expected.tripId || value.currency !== expected.currency ||
      !/^[A-Z]{3}$/.test(expected.currency) || value.dayBasis !== 'UTC' || value.asOfUtcDay !== expected.utcDay ||
      !/^\d{4}-\d{2}-\d{2}$/.test(expected.utcDay)) return null;
  const day = expected.utcDay;
  if (value.status === 'no_budget' || value.status === 'unavailable') return { status: value.status, asOfUtcDay: day };
  const { budgetMinor, spentMinor, remainingMinor, remainingDays, dailyAllowanceMinor, projectedTotalMinor, exponent, phase, alert } = value;
  if (value.status !== 'available' || value.basis !== 'verified_shared_nonarchived' ||
      (exponent !== 0 && exponent !== 2 && exponent !== 3) ||
      (phase !== 'before' && phase !== 'during' && phase !== 'after' && phase !== 'closed') ||
      !minor(budgetMinor) || !minor(spentMinor) || !minor(remainingMinor) ||
      typeof remainingDays !== 'number' || !Number.isSafeInteger(remainingDays) || remainingDays < 0 ||
      (dailyAllowanceMinor !== null && !minor(dailyAllowanceMinor)) || (projectedTotalMinor !== null && !minor(projectedTotalMinor))) return null;
  const budget = BigInt(budgetMinor), spent = BigInt(spentMinor), remaining = BigInt(remainingMinor);
  if (budget <= BigInt(0) || spent < BigInt(0) || budget - spent !== remaining ||
      ((phase === 'closed' || phase === 'after') !== (remainingDays === 0)) ||
      (remainingDays === 0 ? dailyAllowanceMinor !== null : dailyAllowanceMinor === null || BigInt(dailyAllowanceMinor) !== (remaining > BigInt(0) ? remaining : BigInt(0)) / BigInt(remainingDays)) ||
      (projectedTotalMinor !== null && (phase !== 'during' || remainingDays < 2 || BigInt(projectedTotalMinor) < spent))) return null;
  let code: PaceAlertCode | null = null;
  if (remainingDays > 0) {
    if (spent > budget) code = 'over_budget';
    else if (spent === budget) code = 'budget_reached';
    else if (spent * BigInt(100) >= budget * BigInt(90)) code = 'near_limit';
    else if (spent * BigInt(100) >= budget * BigInt(75)) code = 'high_utilization';
    else if (projectedTotalMinor !== null && BigInt(projectedTotalMinor) > budget) code = 'pace_over_budget';
  }
  if (code === null ? alert !== null : !isRecord(alert) || alert.code !== code) return null;
  return { status: 'available', asOfUtcDay: day, currency: expected.currency, exponent, phase, budgetMinor, spentMinor, remainingMinor,
    remainingDays, dailyAllowanceMinor, projectedTotalMinor, alert: code };
}
