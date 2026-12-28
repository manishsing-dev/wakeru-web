import { exactMinorV1 } from '../../lib/exactExpenseV1.ts';
import { reviewedDestinationRate } from './expenseRateReview.ts';
import { allocateReceiptItems } from './receiptItemAllocation.ts';
import type { ITrip } from '../../types/trip.types.ts';
import type { ExpenseCategory } from '../../types/expense.types.ts';

/** Match the deployed expense DTO and native currency-exponent contract; no unknown-currency guess. */
export function receiptCurrencyDecimals(currency: string): number | null {
  if (currency === 'JPY') return 0;
  if (currency === 'KWD') return 3;
  return ['INR','USD','EUR','GBP','AED','THB','SGD','AUD','CAD','CHF','SAR','MYR','IDR','PHP'].includes(currency)
    ? 2 : null;
}

export function parseReceiptAmount(text: string, decimals: number): { amount: number; minor: number } | null {
  const raw = text.trim();
  if (raw.length > 64 || !/^\d+(?:\.\d+)?$/.test(raw)) return null;
  const fraction = raw.split('.')[1] || '';
  if (fraction.length > decimals) return null;
  const amount = Number(raw);
  const minor = exactMinorV1(amount, decimals);
  if (minor === null) return null;
  const [whole, decimal = ''] = raw.split('.');
  const exactTextMinor = BigInt(whole) * BigInt(10 ** decimals) + BigInt(decimal.padEnd(decimals, '0') || '0');
  return BigInt(minor) === exactTextMinor ? { amount, minor } : null;
}

export function receiptAmountLabel(amount: number, currency: string): string {
  const decimals = receiptCurrencyDecimals(currency);
  return decimals === null ? 'Amount unavailable' : `${currency} ${amount.toFixed(decimals)}`;
}

export type ReviewedReceiptDraft = {
  tripId: string;
  stopId: string;
  ownerId: string;
  paidBy: string;
  merchant: string;
  date: string;
  category: ExpenseCategory;
  total: string;
  tax: string;
  /** Optional manual tip included in total; never inferred from OCR. */
  tip?: string;
  splitMethod: 'equal' | 'personal' | 'itemized';
  lineTotalsReviewed: boolean;
  items: readonly { id: string; price: string; quantity: string; assignedMemberIds: readonly string[] }[];
};

export function reviewReceiptExpense(trip: ITrip | null | undefined, draft: ReviewedReceiptDraft) {
  const fail = (reason: string) => ({ ok: false as const, reason });
  if (!trip || trip._id !== draft.tripId || trip.isArchived || trip.status === 'completed' || trip.status === 'archived')
    return fail('Choose a current editable trip.');
  const active = trip.members?.filter(member => member.isActive !== false) || [];
  const memberIds = active.map(member => member.userId).sort();
  const owner = active.find(member => member.userId === draft.ownerId);
  if (!owner || owner.role === 'viewer' || !memberIds.includes(draft.paidBy)
      || memberIds.length === 0 || new Set(memberIds).size !== memberIds.length || memberIds.some(id => !id))
    return fail('Choose an authorized current payer and reload trip members.');
  if (draft.paidBy !== draft.ownerId && !trip.allowAnyPayer && !['owner','admin'].includes(owner.role))
    return fail('This trip does not permit recording another member as payer.');
  const stop = trip.stops?.find(item => item._id === draft.stopId);
  const reviewed = reviewedDestinationRate(draft.stopId, stop, trip.baseCurrency);
  if (!reviewed) return fail('Select a destination with a valid stored exchange rate.');
  const currency = reviewed.proof.localCurrency;
  const decimals = receiptCurrencyDecimals(currency);
  if (decimals === null || receiptCurrencyDecimals(reviewed.proof.baseCurrency) === null)
    return fail('This currency is not supported for exact receipt amounts.');
  const total = parseReceiptAmount(draft.total, decimals);
  const tax = parseReceiptAmount(draft.tax.trim() || '0', decimals);
  const tip = parseReceiptAmount(draft.tip?.trim() || '0', decimals);
  if (!total || total.minor <= 0 || !tax || !tip || tax.minor > total.minor || tip.minor > total.minor - tax.minor)
    return fail('Enter valid local total, tax and optional tip amounts using the selected currency precision.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date)) return fail('Choose a valid receipt date.');
  const date = new Date(`${draft.date}T12:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0,10) !== draft.date)
    return fail('Choose a valid receipt date.');
  let split: { method: 'equal'; memberIds: string[] } | { method: 'personal' } |
    { method: 'exact'; members: {userId: string; amountLocal: number}[] };
  let shares: {userId: string; amountMinor: number; amountLocal: number}[] | undefined;
  if (draft.splitMethod === 'itemized') {
    if (!draft.lineTotalsReviewed) return fail('Confirm that each line amount is its total before tax and tip, not its unit price.');
    const items = draft.items.map(item => ({
      id: item.id,
      price: parseReceiptAmount(item.price, decimals)?.amount ?? NaN,
      assignedMemberIds: item.assignedMemberIds,
    }));
    if (draft.items.some(item => !/^\d+$/.test(item.quantity) || !Number.isSafeInteger(Number(item.quantity)) || Number(item.quantity) <= 0))
      return fail('Enter valid positive whole quantities.');
    const allocation = allocateReceiptItems(items, memberIds, total.amount, tax.amount, decimals, tip.amount);
    if (!allocation.ok) return fail(allocation.reason);
    shares = allocation.shares;
    split = { method: 'exact', members: shares.map(({userId, amountLocal}) => ({userId, amountLocal})) };
  } else {
    split = draft.splitMethod === 'equal' ? { method:'equal', memberIds } : {method:'personal'};
  }
  const payload = {
    stopId: draft.stopId,
    title: draft.merchant.trim() || 'Receipt Expense',
    category: draft.category,
    amountLocal: total.amount,
    paidBy: draft.paidBy,
    date: date.toISOString(),
    notes: draft.tax.trim() ? `Tax recorded: ${receiptAmountLabel(tax.amount, currency)}` : undefined,
    expectedStopRate: reviewed.proof,
    split,
  };
  return { ok: true as const, payload, currency, totalMinor: total.minor, taxMinor: tax.minor, tipMinor: tip.minor, shares,
    fingerprint: JSON.stringify([draft.tripId, draft.ownerId, memberIds, tax.minor, tip.minor, payload]) };
}

export function receiptValidationApproved(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const response = value as { valid?: unknown; duplicateDetected?: unknown };
  return response.valid === true && response.duplicateDetected === false;
}

export function receiptAmountMayPrefill(ocrCurrency: unknown, selectedCurrency: string): boolean {
  return receiptCurrencyDecimals(selectedCurrency) !== null && ocrCurrency === selectedCurrency;
}
