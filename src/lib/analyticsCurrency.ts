/** A currency period is an independent backend result. Never replace null/zero
 * with another range or sum major units across currencies. */
type Row = Record<string, unknown>;
const record = (value: unknown): Row | null =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Row : null;
const currencyCode = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Z]{3}$/.test(value);
export const finiteAmount = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

type PeriodKind = 'user' | 'yearly';
interface CurrencyGroup { currency: string; totalSpent: number; totalExpenses: number; }
interface CurrencyPeriod<T> {
  status: 'ready' | 'empty' | 'unavailable';
  currency: string | null;
  groups: CurrencyGroup[];
  selected: T | null;
  mixed: boolean;
  totalExpenses: number | null;
}

export function selectAnalyticsPeriod<T>(raw: T | null | undefined, kind: PeriodKind, preferred?: string): CurrencyPeriod<T> {
  const empty = {status:'unavailable',currency:null,groups:[],selected:null,mixed:false,totalExpenses:null} as const;
  const root = record(raw);
  if (!root) return {...empty,groups:[]};
  const summary = (row: Row) => kind === 'user' ? record(row.summary) : row;
  const readCurrency = (row: Row) => kind === 'user' ? summary(row)?.baseCurrency : row.currency;
  const top = summary(root);
  if (!top) return {...empty,groups:[]};
  const count = finiteAmount(top.totalExpenses);
  const totalExpenses = count !== null && Number.isSafeInteger(count) && count >= 0 ? count : null;
  const hasGroups = Object.prototype.hasOwnProperty.call(root,'byCurrency');
  const data = root.byCurrency;
  if (hasGroups) {
    if (!Array.isArray(data)) return {...empty,groups:[],totalExpenses};
    const groups: CurrencyGroup[] = [];
    const seen = new Set<string>();
    for (const rawGroup of data) {
      const group = record(rawGroup);
      const groupSummary = group && summary(group);
      if (!group || !groupSummary || !currencyCode(group.currency) ||
          readCurrency(group) !== group.currency || seen.has(group.currency)) return {...empty,groups:[],totalExpenses};
      const total = finiteAmount(groupSummary.totalSpent), n = finiteAmount(groupSummary.totalExpenses);
      if (total === null || n === null || !Number.isSafeInteger(n) || n < 0) return {...empty,groups:[],totalExpenses};
      seen.add(group.currency);
      groups.push({currency:group.currency,totalSpent:total,totalExpenses:n});
    }
    if (groups.length > 0) {
      const chosen = groups.find(item=>item.currency===preferred) ?? groups[0];
      const selected = data.find(item=>record(item)?.currency===chosen.currency) as T;
      return {status:'ready',currency:chosen.currency,groups,selected,mixed:groups.length>1,totalExpenses:chosen.totalExpenses};
    }
    if (top.totalSpent === 0 && totalExpenses === 0) {
      const currency = readCurrency(root);
      return {status:'empty',currency:currencyCode(currency)?currency:null,groups,selected:raw as T,mixed:false,totalExpenses};
    }
    return {...empty,groups:[],totalExpenses};
  }
  // Older single-currency payloads are usable only with an explicit monetary currency.
  const oldCurrency=readCurrency(root);
  if (currencyCode(oldCurrency) && finiteAmount(top.totalSpent)!==null)
    return {status:'ready',currency:oldCurrency,groups:[],selected:raw as T,mixed:false,totalExpenses};
  if (top.totalSpent===0 && totalExpenses===0)
    return {status:'empty',currency:null,groups:[],selected:raw as T,mixed:false,totalExpenses};
  return {...empty,groups:[],totalExpenses};
}
