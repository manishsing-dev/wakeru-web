/** Filtered finance summaries come from the API, not visible/paginated rows.
 * Legacy mixed scalars are not trusted because older servers used nominal FX. */
export const SUMMARY_FIELDS = ['totalIncome', 'totalExpense', 'netAmount', 'totalLent', 'totalBorrowed', 'totalRepaid'] as const;
export type SummaryField = typeof SUMMARY_FIELDS[number];
export type TransactionSummaryAmounts = Record<SummaryField, number>;
export type SummaryNormalization =
  | { status: 'empty' | 'single_currency'; baseCurrency: string }
  | { status: 'unavailable'; baseCurrency: string; reason: 'missing_or_stale_fx' }
  | { status: 'converted'; baseCurrency: string; source: 'frankfurter' | 'cache'; rateDate: string; fetchedAt: string; rates: Record<string, number>; providerQuotes: Record<string, number> };

export type TransactionSummary = Record<SummaryField, number | null> & {
  baseCurrency: string;
  byCurrency?: Record<string, TransactionSummaryAmounts>;
  normalization?: SummaryNormalization;
};

interface Group { currency: string; amounts: TransactionSummaryAmounts }
export interface FilteredSummary {
  status: 'empty' | 'single_currency' | 'converted' | 'unavailable';
  combined: Group | null;
  groups: Group[];
  source?: 'frankfurter' | 'cache';
  rateDate?: string;
}

const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
const currencyCode = (value: unknown): value is string => typeof value === 'string' && /^[A-Z]{3}$/.test(value);
function amounts(value: unknown): TransactionSummaryAmounts | null {
  const row = record(value);
  if (!row || SUMMARY_FIELDS.some(field => typeof row[field] !== 'number' || !Number.isFinite(row[field]))) return null;
  return Object.fromEntries(SUMMARY_FIELDS.map(field => [field, row[field]])) as TransactionSummaryAmounts;
}
const allZero = (row: TransactionSummaryAmounts) => SUMMARY_FIELDS.every(field => row[field] === 0);

export function resolveFilteredTransactionSummary(value: unknown, total?: number): FilteredSummary {
  const unavailable: FilteredSummary = {status:'unavailable',combined:null,groups:[]};
  const summary = record(value);
  if (!summary) return unavailable;
  const rawGroups = record(summary.byCurrency);
  if (!rawGroups) return unavailable; // No proof of which denominations the legacy scalar covers.
  const groups: Group[] = [];
  for (const [currency, raw] of Object.entries(rawGroups)) {
    const values = amounts(raw);
    if (!currencyCode(currency) || !values) return unavailable;
    groups.push({currency, amounts:values});
  }
  const normalization = record(summary.normalization);
  const baseCurrency = summary.baseCurrency;
  const top = amounts(summary);
  const groupedOnly: FilteredSummary = {...unavailable,groups};
  if (normalization && normalization.baseCurrency !== baseCurrency) return groupedOnly;
  if (normalization?.status === 'unavailable') return groupedOnly;
  if (normalization?.status === 'converted') {
    if (!currencyCode(baseCurrency) || !top || groups.length === 0) return groupedOnly;
    const source = normalization.source === 'frankfurter' || normalization.source === 'cache' ? normalization.source : undefined;
    if (!source) return groupedOnly;
    const rates = record(normalization.rates);
    if (!rates || rates[baseCurrency] !== 1 || groups.some(group => typeof rates[group.currency] !== 'number' || !Number.isFinite(rates[group.currency]) || (rates[group.currency] as number) <= 0)) return groupedOnly;
    const rateDate = typeof normalization.rateDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(normalization.rateDate) ? normalization.rateDate : undefined;
    const rateDay = rateDate ? new Date(rateDate+'T00:00:00.000Z') : null;
    if (!rateDate || !rateDay || !Number.isFinite(rateDay.getTime()) || rateDay.toISOString().slice(0,10)!==rateDate ||
      typeof normalization.fetchedAt!=='string' || !Number.isFinite(Date.parse(normalization.fetchedAt))) return groupedOnly;
    return {status:'converted',combined:{currency:baseCurrency,amounts:top},groups,source,rateDate};
  }
  // The source group is the actual denomination even for older backends with a
  // different preference/base. Never relabel it as the viewer's currency.
  if (groups.length === 1 && (!normalization || (normalization.status === 'single_currency' && groups[0].currency === baseCurrency))) {
    return {status:'single_currency',combined:groups[0],groups};
  }
  if (groups.length === 0 && total === 0 && top && allZero(top) && currencyCode(baseCurrency) &&
      (!normalization || normalization.status === 'empty')) {
    return {status:'empty',combined:{currency:baseCurrency,amounts:top},groups};
  }
  return groupedOnly;
}
