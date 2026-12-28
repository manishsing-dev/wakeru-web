import { exactMinorV1 } from './exactExpenseV1.ts';

const exponents: Readonly<Record<string,number>> = {
  JPY:0, KRW:0, VND:0, CLP:0, ISK:0, BHD:3, KWD:3, OMR:3, JOD:3,
  INR:2, USD:2, EUR:2, GBP:2, AUD:2, CAD:2, CHF:2, SGD:2, AED:2, SAR:2, THB:2, MYR:2, IDR:2, PHP:2,
};
const exactId = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.trim() === value;
const record = (value: unknown): Record<string,unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string,unknown> : null;
function exponent(currency: unknown): number | null {
  return typeof currency === 'string' && Object.prototype.hasOwnProperty.call(exponents,currency) ? exponents[currency] : null;
}
export type SettlementExplanation = {
  headline: string;
  detail: string;
  amounts: { label: string; value: string }[];
};
const unavailable = (): SettlementExplanation => ({
  headline:'Current transfer unavailable',
  detail:'Refresh the verified settlement ledger before relying on payment amounts.',
  amounts:[],
});
const amountLabel = (minor: number, currency: string, decimals: number) =>
  `${currency} ${(minor / 10 ** decimals).toFixed(decimals)}`;

/** Explain only the current authoritative transfer; never infer paid amounts
 * from other expenses, display names, history gaps, or a proposed payment. */
export function explainSettlementTransfer(snapshot: unknown, tripId: string, transactionId: string, current: boolean): SettlementExplanation {
  const plan = record(snapshot);
  if (!current || !plan || plan.tripId !== tripId || !exactId(tripId) || !exactId(transactionId) ||
      plan.isStale !== false || plan.localPreview === true || !Array.isArray(plan.transactions)) return unavailable();
  const currency = plan.baseCurrency;
  const decimals = exponent(currency);
  if (typeof currency !== 'string' || decimals === null) return unavailable();
  const matches = plan.transactions.filter(row => record(row)?._id === transactionId);
  if (matches.length !== 1) return unavailable();
  const row = record(matches[0]);
  if (!row || !exactId(row.from) || !exactId(row.to) || row.from === row.to || row.baseCurrency !== currency ||
      (row.id !== undefined && row.id !== transactionId) || typeof row.amountBase !== 'number') return unavailable();
  const total = exactMinorV1(row.amountBase,decimals);
  if (total === null || total <= 0) return unavailable();
  const value = amountLabel(total,currency,decimals);
  if (row.status === 'confirmed') return {
    headline:'Confirmed transfer',
    detail:'The recipient confirmed this transfer. This historical amount is not an outstanding balance.',
    amounts:[{label:'Confirmed amount',value}],
  };
  if (row.status === 'pending') return {
    headline:'Outstanding transfer',
    detail:'The ledger shows this amount remains outstanding. Reporting or opening a payment link does not count as confirmation.',
    amounts:[{label:'Outstanding balance',value}],
  };
  if (row.status === 'initiated') {
    const claim = typeof row.claimedAmountBase === 'number' ? exactMinorV1(row.claimedAmountBase,decimals) : null;
    if (claim === null || claim <= 0 || claim > total) return {
      headline:'Awaiting confirmation',
      detail:'A claim is awaiting confirmation, but the reported amount is unavailable. The outstanding balance is unchanged until confirmation.',
      amounts:[{label:'Outstanding balance',value}],
    };
    return {
      headline:'Awaiting confirmation',
      detail:'A reported payment is not yet confirmed. The reported amount is included in the outstanding balance, not an additional debt. Do not pay again based only on this preview.',
      amounts:[
        {label:'Outstanding balance',value},
        {label:'Reported, not confirmed',value:amountLabel(claim,currency,decimals)},
        {label:'Balance outside this claim',value:amountLabel(total-claim,currency,decimals)},
      ],
    };
  }
  if (row.status === 'disputed' || row.status === 'rejected') return {
    headline:row.status === 'disputed' ? 'Disputed transfer' : 'Rejected payment claim',
    detail:'This is still outstanding. Review the current claim status with the recipient; no confirmed payment is inferred.',
    amounts:[{label:'Outstanding balance',value}],
  };
  return unavailable();
}

export const SETTLEMENT_LINK_NOTE = 'Linked expense totals are full bills, not the amount allocated to this net transfer. Only server-provided links are shown.';

export function verifiedSettlementExpenseTotal(expense: unknown, currency: unknown): string | null {
  const row = record(expense);
  const decimals = exponent(currency);
  if (!row || typeof currency !== 'string' || decimals === null || row.baseCurrency !== currency || typeof row.amountBase !== 'number') return null;
  const minor = exactMinorV1(row.amountBase,decimals);
  return minor === null ? null : amountLabel(minor,currency,decimals);
}
