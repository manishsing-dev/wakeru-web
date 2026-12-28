/** Read-only, allow-listed projection of the authorized expense-detail response. */
export interface AuditScope {
  userId: string;
  region: string;
  revision: number;
  regionRevision?: number;
  accessRevision?: number;
}

export function sameExpenseAuditScope(a: AuditScope, b: AuditScope): boolean {
  return a.userId === b.userId && a.region === b.region &&
    a.revision === b.revision && a.regionRevision === b.regionRevision &&
    a.accessRevision === b.accessRevision;
}

/** Only a current, idle, successful network observation may be presented. */
export function canDisplayExpenseAudit(
  captured: AuditScope,
  current: AuditScope,
  query: { isSuccess: boolean; isFetching: boolean; isError: boolean; fetchStatus: string },
): boolean {
  return sameExpenseAuditScope(captured, current) && query.isSuccess &&
    !query.isFetching && !query.isError && query.fetchStatus === 'idle';
}

type RecordValue = Record<string, unknown>;
const object = (value: unknown): value is RecordValue =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const id = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9_-]{1,160}$/.test(value);
/** Normalize only exact expense trip references, not arbitrary fallback text. */
export function expenseAuditTripId(input: unknown): string {
  if (id(input)) return input;
  if (object(input)) {
    const candidate = input._id ?? input.id;
    if (id(candidate) && (input._id === undefined || input._id === candidate) &&
        (input.id === undefined || input.id === candidate)) return candidate;
  }
  return '';
}
const exactDate = (value: unknown): string | undefined => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value)) return;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return;
  const canonical = date.toISOString();
  if (canonical.slice(0, 19) !== value.slice(0, 19)) return;
  return canonical;
};

const labels = {
  title: 'Title', category: 'Category', date: 'Date', paidBy: 'Paid by',
  splitMethod: 'Split method', splits: 'Split allocations', notes: 'Notes',
  location: 'Location', tags: 'Tags', isArchived: 'Archive status',
  amountLocal: 'Local amount', amountBase: 'Base amount',
} as const;
type Field = keyof typeof labels;
type FormattedValue = { display: string; preview: string };
type AuditChange = { field: Field; label: string; before: FormattedValue; after: FormattedValue };
export type AuditEvent = { timestamp: string; actor: string; changes: AuditChange[] };
export type ExpenseAudit = { events: AuditEvent[]; omitted: boolean };
const unavailable = 'Unavailable';
const value = (display: string, preview = display): FormattedValue => ({ display, preview });
const currencies: Readonly<Record<string, number>> = {
  INR: 2, USD: 2, EUR: 2, GBP: 2, AED: 2, THB: 2, SGD: 2, AUD: 2,
  CAD: 2, JPY: 0, KWD: 3, IDR: 2, NZD: 2, CHF: 2, CNY: 2,
};

function money(minor: unknown, currency: unknown): string | undefined {
  if (typeof minor !== 'string' || !/^\d{1,16}$/.test(minor) ||
      !Number.isSafeInteger(Number(minor)) || typeof currency !== 'string' ||
      !/^[A-Z]{3}$/.test(currency)) return;
  const digits = minor.replace(/^0+(?=\d)/, '');
  const exponent = currencies[currency];
  if (exponent === undefined) return `${digits} ${currency} minor units`;
  if (!exponent) return `${currency} ${digits}`;
  const padded = digits.padStart(exponent + 1, '0');
  return `${currency} ${padded.slice(0, -exponent)}.${padded.slice(-exponent)}`;
}

function participant(raw: unknown, viewers: readonly string[]): string {
  return id(raw) ? viewers.includes(raw) ? 'You' : `Member ${raw}` : 'Unknown participant';
}
function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}
function enumValue(input: unknown, allowed: readonly string[]): FormattedValue {
  return value(typeof input === 'string' && allowed.includes(input) ? input : unavailable);
}
function formatValue(field: Field, raw: unknown, exactMinor: unknown, currency: unknown, viewers: readonly string[]): FormattedValue {
  switch (field) {
    case 'title':
      return value(typeof raw === 'string' && raw.length <= 512 && raw !== '[UNAVAILABLE]' ? raw : unavailable, '[Title omitted]');
    case 'notes': return value('[Encrypted]');
    case 'tags':
    case 'location': return value('[Redacted]');
    case 'paidBy': return value(participant(raw, viewers), '[Participant omitted]');
    case 'date': return value(exactDate(raw) ?? unavailable);
    case 'category': return enumValue(raw, ['food', 'stay', 'transport', 'activity', 'shopping', 'health', 'other']);
    case 'splitMethod': return enumValue(raw, ['equal', 'percentage', 'exact', 'shares', 'personal']);
    case 'isArchived': return value(typeof raw === 'boolean' ? raw ? 'Archived' : 'Active' : unavailable);
    case 'amountLocal':
    case 'amountBase': {
      const exact = money(exactMinor, currency);
      // Legacy amounts cannot inherit the expense's current currency.
      return value(exact ?? (finite(raw) ? `Recorded value ${raw} (exact currency unavailable)` : unavailable));
    }
    case 'splits': {
      if (!Array.isArray(raw) || raw.length > 100 || !raw.every(object)) return value(unavailable);
      const rows = raw.map(row => {
        const amounts = [
          `local: ${money(row.amountLocalMinor, row.localCurrency) ?? unavailable}`,
          `base: ${money(row.amountBaseMinor, row.baseCurrency) ?? unavailable}`,
          ...(finite(row.percentage) && row.percentage <= 100 ? [`${row.percentage}%`] : []),
          ...(finite(row.shares) ? [`${row.shares} shares`] : []),
        ];
        return `${participant(row.userId, viewers)} • ${amounts.join(' • ')}`;
      });
      return value(rows.length ? rows.join('\n') : 'No allocations', `${rows.length} allocation(s); participant details omitted`);
    }
  }
}

function readChange(raw: unknown, viewers: readonly string[]): AuditChange | undefined {
  if (!object(raw) || typeof raw.field !== 'string' || !Object.prototype.hasOwnProperty.call(labels, raw.field)) return;
  const field = raw.field as Field;
  return {
    field, label: labels[field],
    before: formatValue(field, raw.oldValue, raw.oldAmountMinor, raw.oldCurrency, viewers),
    after: formatValue(field, raw.newValue, raw.newAmountMinor, raw.newCurrency, viewers),
  };
}

/** Refuse missing, mismatched, undocumented or unverified expense detail. */
export function readExpenseAudit(response: unknown, expenseId: string, tripId: string, viewerIds: readonly string[]): ExpenseAudit {
  const viewers = viewerIds.filter(id);
  if (!id(expenseId) || !viewers.length || !object(response) || response.success !== true ||
      !object(response.data) || !object(response.data.expense)) throw new Error('History unavailable');
  const expense = response.data.expense;
  const actualId = expense._id ?? expense.id;
  const actualTrip = expenseAuditTripId(expense.tripId);
  if (actualId !== expenseId || (expense.id !== undefined && expense.id !== expenseId) ||
      (expense._id !== undefined && expense._id !== expenseId) ||
      (tripId && actualTrip !== tripId) ||
      typeof expense.isPrivateVault !== 'boolean' ||
      (expense.isPrivateVault && ![expense.paidBy, expense.addedBy].some(v => id(v) && viewers.includes(v))) ||
      !Array.isArray(expense.expenseHistory) || expense.expenseHistory.length > 1000) {
    throw new Error('History unavailable');
  }
  const events: AuditEvent[] = [];
  let omitted = false;
  for (const entry of expense.expenseHistory) {
    if (!object(entry) || !Array.isArray(entry.changes) || entry.changes.length > 100) {
      omitted = true; continue;
    }
    const timestamp = exactDate(entry.changedAt);
    if (!timestamp) { omitted = true; continue; }
    const changes: AuditChange[] = [];
    for (const item of entry.changes) {
      const change = readChange(item, viewers);
      if (change) changes.push(change); else omitted = true;
    }
    if (!changes.length) { omitted = true; continue; }
    events.push({ timestamp, actor: participant(entry.changedBy, viewers), changes });
  }
  return { events: events.sort((a, b) => b.timestamp.localeCompare(a.timestamp)), omitted };
}

export function pageExpenseAudit(audit: ExpenseAudit, requestedPage: number) {
  const pageSize = 10;
  const total = audit.events.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.max(1, Math.min(pages, Number.isSafeInteger(requestedPage) ? requestedPage : 1));
  return { page, pages, total, events: audit.events.slice((page - 1) * pageSize, page * pageSize) };
}

/** Explicit preview only: no participant IDs, titles, notes, attachments, raw payloads or transmission. */
export function previewExpenseAudit(audit: ExpenseAudit, requestedPage: number): string {
  const page = pageExpenseAudit(audit, requestedPage);
  return [
    `Expense edit history • redacted current-page preview (${page.page}/${page.pages})`,
    `Returned edit events: ${page.total}`,
    ...(audit.omitted ? ['Some returned records could not be verified and are excluded.'] : []),
    ...page.events.flatMap(event => [
      event.timestamp,
      ...event.changes.map(change => `${change.label}: ${change.before.preview} → ${change.after.preview}`),
    ]),
  ].join('\n');
}

/** Release only the exact reviewed page after a new authorized observation.
 * The caller supplies a local-only sink, never a network/share destination. */
export type AuditExportObservation = {
  data?: ExpenseAudit;
  isSuccess: boolean;
  isError: boolean;
  isFetching: boolean;
  fetchStatus: string;
};
export type ExpenseAuditExport = { filename: string; text: string };
export type AuditExportResult = 'exported' | 'unavailable' | 'changed' | 'failed';

export async function releaseReviewedExpenseAudit(input: {
  scope: AuditScope;
  reviewed: ExpenseAudit;
  page: number;
  currentScope: () => AuditScope;
  currentObservation: () => AuditExportObservation;
  isReviewCurrent: () => boolean;
  reauthorize: () => Promise<AuditExportObservation>;
  releaseLocal: (file: ExpenseAuditExport) => void | Promise<void>;
}): Promise<AuditExportResult> {
  const current = (observation: AuditExportObservation, data: ExpenseAudit) =>
    input.isReviewCurrent() &&
    canDisplayExpenseAudit(input.scope, input.currentScope(), observation) &&
    observation.data === data;
  const reviewedPage = pageExpenseAudit(input.reviewed, input.page);
  if (!reviewedPage.events.length || reviewedPage.page !== input.page ||
      !current(input.currentObservation(), input.reviewed)) return 'unavailable';
  // Compare only the reviewed page and its bounded pagination/omission metadata.
  // Compare actual projected values as well as the redacted preview so a changed
  // title/actor cannot silently bypass a fresh review merely because it is redacted.
  const reviewedProof = JSON.stringify({ ...reviewedPage, omitted: input.reviewed.omitted });
  let fresh: AuditExportObservation;
  try { fresh = await input.reauthorize(); }
  catch { return 'unavailable'; }
  if (!fresh.data || !current(fresh, fresh.data) ||
      !current(input.currentObservation(), fresh.data)) return 'unavailable';
  const freshPage = pageExpenseAudit(fresh.data, input.page);
  if (reviewedProof !== JSON.stringify({ ...freshPage, omitted: fresh.data.omitted })) return 'changed';
  const text = previewExpenseAudit(fresh.data, input.page)
    .replace('redacted current-page preview', 'redacted current-page export');
  // Re-check immediately before exposing any bytes to the local export sink.
  if (!current(input.currentObservation(), fresh.data)) return 'unavailable';
  try {
    await input.releaseLocal({ filename: `wakeru-expense-audit-page-${input.page}.txt`, text });
    return 'exported';
  } catch { return 'failed'; }
}

/** Adapt the live query cache state; a rendered stale closure is not authority. */
export function expenseAuditObservation(state?: {
  data?: ExpenseAudit;
  status?: string;
  fetchStatus?: string;
}): AuditExportObservation {
  return {
    data: state?.data,
    isSuccess: state?.status === 'success',
    isError: state?.status === 'error',
    isFetching: state?.fetchStatus === 'fetching',
    fetchStatus: state?.fetchStatus ?? 'unavailable',
  };
}

/** Browser-local text download. No upload, network request, or external app. */
export function downloadExpenseAuditText(file: ExpenseAuditExport): void {
  if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') throw new Error('Download unavailable');
  const href = URL.createObjectURL(new Blob([file.text], { type: 'text/plain;charset=utf-8' }));
  try {
    const link = document.createElement('a');
    try {
      link.href = href;
      link.download = file.filename;
      document.body.appendChild(link);
      link.click();
    } finally {
      link.remove();
    }
  } finally {
    // Allow the browser to start reading the local Blob before releasing it.
    setTimeout(() => URL.revokeObjectURL(href), 0);
  }
}
