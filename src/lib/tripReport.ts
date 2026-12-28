import { getStopDisplayLabel } from '@/app/(traveler)/trips/[id]/tripDestinationUtils';
import { formatCurrency, formatDate, formatDateRange } from '@/lib/formatters';
import type { IExpense } from '@/types/expense.types';
import type { ISettlement } from '@/types/settlement.types';
import type { ITrip, ITripMember } from '@/types/trip.types';
import { buildReconciliationReportLines, type SpendReconciliationState } from './spendReconciliation';

import { expenseAmountInBase, validOverviewCurrency } from '@/app/(traveler)/trips/[id]/tripOverviewSnapshot';
import { exactMinorV1 } from './exactExpenseV1';
import { getCurrencyConfig } from './money';

export type ReportExpenseCoverage = 'complete' | 'partial' | 'unavailable';
export interface TripReportOptions {
  settlement?: ISettlement | null;
  reconciliation?: SpendReconciliationState;
  expenseCoverage?: ReportExpenseCoverage;
}
export interface TripReportMemberBalanceRow {
  userId: string;
  name: string;
  paidBase: number | null;
  shareBase: number | null;
  preSettlementNet: number | null;
  outstandingNet: number | null;
  balanceSource: 'settlement' | 'expense_fallback' | 'unavailable';
}

const OPEN_STATUSES = new Set(['pending', 'initiated', 'disputed']);
const TERMINAL_STATUSES = new Set(['confirmed', 'cancelled']);
type MemberRef = ITripMember & { firebaseUid?: string };
type PartyRef = { _id?: unknown; id?: unknown; userId?: unknown; firebaseUid?: unknown };

function knownId(value: unknown): value is string {
  return typeof value === 'string' && !!value && value.trim() === value;
}
function uniqueIds(values: unknown[]): string[] {
  return [...new Set(values.filter(knownId))];
}
function partyIds(value: unknown, explicitId: unknown): string[] {
  if (value && typeof value === 'object') {
    const obj = value as PartyRef;
    return uniqueIds([explicitId, obj.userId, obj.firebaseUid, obj._id, obj.id]);
  }
  return uniqueIds([explicitId, value]);
}
function memberIds(member: MemberRef): string[] {
  return uniqueIds([member.userId, member.id, member.firebaseUid]);
}
function exactMemberIndex(members: MemberRef[], ids: string[]): number {
  if (!ids.length) return -1;
  const matches = members.flatMap((member, index) =>
    ids.every(candidate => memberIds(member).includes(candidate)) ? [index] : [],
  );
  return matches.length === 1 ? matches[0] : -1;
}
function exactMinor(value: unknown, currency: string | null): bigint | null {
  if (typeof value !== 'number' || !currency) return null;
  const minor = exactMinorV1(value, getCurrencyConfig(currency).decimals);
  return minor === null ? null : BigInt(minor);
}
function major(value: bigint | null, currency: string | null): number | null {
  if (value === null || !currency) return null;
  const int = Number(value);
  if (!Number.isSafeInteger(int)) return null;
  return int / 10 ** getCurrencyConfig(currency).decimals;
}
function money(value: number | null, currency: string | null): string {
  return value === null || !currency ? 'Unavailable' : formatCurrency(value, currency);
}
function currentTripId(trip: ITrip): string | null {
  if (knownId(trip._id) && knownId(trip.id) && trip._id !== trip.id) return null;
  return knownId(trip._id) ? trip._id : knownId(trip.id) ? trip.id : null;
}
function currentCurrency(trip: ITrip): string | null {
  // A missing base denomination must not silently become the app default INR.
  return validOverviewCurrency(trip.baseCurrency);
}
export function verifiedTripSettlement(trip: ITrip, settlement?: ISettlement | null) {
  const currency = currentCurrency(trip);
  const tripId = currentTripId(trip);
  const members: MemberRef[] = Array.isArray(trip.members) ? trip.members : [];
  const invalid = { ready: false as const, outstandingByMember: [] as number[], confirmed: null, outstanding: null };
  if (!currency || !tripId || !settlement || settlement.isStale === true ||
      settlement.tripId !== tripId || (settlement.baseCurrency ?? settlement.currency) !== currency ||
      !Array.isArray(settlement.transactions) ||
      (settlement.totalTransactions !== undefined && settlement.totalTransactions !== settlement.transactions.length) ||
      (!settlement.transactions.length && settlement.isFullySettled !== true)) return invalid;
  const ids = members.flatMap(memberIds);
  if (members.some(member => memberIds(member).length === 0) || new Set(ids).size !== ids.length) return invalid;
  const perMember = members.map(() => BigInt(0));
  let confirmed = BigInt(0), outstanding = BigInt(0);
  const seen = new Set<string>();
  for (const tx of settlement.transactions) {
    const status = typeof tx.status === 'string' ? tx.status.toLowerCase() : '';
    const id = tx.id ?? tx._id;
    const raw = tx as unknown as { from?: unknown; to?: unknown };
    const from = exactMemberIndex(members, partyIds(raw.from, tx.fromUserId));
    const to = exactMemberIndex(members, partyIds(raw.to, tx.toUserId));
    // No display-name matching, guessed base money or unknown transfer status.
    const amount = (tx.baseCurrency !== undefined && tx.baseCurrency !== currency) ||
      (tx.currency !== undefined && tx.currency !== currency) ||
      (tx.baseCurrency !== currency && tx.currency !== currency)
      ? null : exactMinor(tx.amountBase ?? tx.amount, currency);
    if (!knownId(id) || seen.has(id) || from < 0 || to < 0 || from === to || amount === null ||
        !(OPEN_STATUSES.has(status) || TERMINAL_STATUSES.has(status))) return invalid;
    seen.add(id);
    if (status === 'confirmed') confirmed += amount;
    if (OPEN_STATUSES.has(status)) {
      perMember[from] -= amount;
      perMember[to] += amount;
      outstanding += amount;
    }
  }
  if ((settlement.isFullySettled === true && outstanding !== BigInt(0)) ||
      (settlement.isFullySettled === false && outstanding === BigInt(0))) return invalid;
  const amounts = perMember.map(value => major(value, currency));
  const confirmedMajor = major(confirmed, currency), outstandingMajor = major(outstanding, currency);
  if (amounts.some(value => value === null) || confirmedMajor === null || outstandingMajor === null) return invalid;
  return { ready: true as const, outstandingByMember: amounts as number[], confirmed: confirmedMajor, outstanding: outstandingMajor };
}

/** Only a complete scoped, exact server settlement provides current outstanding
 * balances. Server member paid/share amounts remain separately labeled gross. */
export function resolveTripReportMemberBalances(
  trip: ITrip,
  settlement?: ISettlement | null,
): TripReportMemberBalanceRow[] {
  const members: MemberRef[] = Array.isArray(trip.members) ? trip.members : [];
  const currency = currentCurrency(trip);
  const snapshot = verifiedTripSettlement(trip, settlement);
  return members.map((member, index) => {
    const paid = exactMinor(member.totalPaidBase, currency), share = exactMinor(member.totalOwesBase, currency);
    const pre = paid !== null && share !== null ? major(paid - share, currency) : null;
    return {
      userId: memberIds(member)[0] ?? '',
      name: member.displayName || member.name || 'Traveler',
      paidBase: major(paid, currency),
      shareBase: major(share, currency),
      preSettlementNet: pre,
      outstandingNet: snapshot.ready ? snapshot.outstandingByMember[index] : null,
      balanceSource: snapshot.ready ? 'settlement' : pre !== null ? 'expense_fallback' : 'unavailable',
    };
  });
}

/** A shared, downloadable report does not export receipts, documents, notes,
 * location, identifiers, or private/unknown-scope expense records. */
function reportExpenses(trip: ITrip, expenses: IExpense[], coverage: ReportExpenseCoverage) {
  const id = currentTripId(trip), currency = currentCurrency(trip);
  const rows: Array<{ title: string; category: string; date: string; paidBy: string; amount: number | null }> = [];
  const seen = new Set<string>();
  if (!id || coverage === 'unavailable') return rows;
  for (const expense of expenses) {
    const proof = expense as IExpense & {isPrivateVault?: boolean};
    const expenseId = expense._id ?? expense.id;
    if (expense.tripId !== id || proof.isPrivateVault !== false || expense.isArchived !== false ||
        !knownId(expenseId) || seen.has(expenseId)) continue;
    seen.add(expenseId);
    const persisted = expenseAmountInBase(expense, currency);
    rows.push({
      title: expense.title || 'Expense', category: expense.category || 'other',
      date: typeof expense.date === 'string' && Number.isFinite(Date.parse(expense.date)) ? formatDate(expense.date) : 'Date unavailable',
      paidBy: expense.paidByName || 'Member', amount: major(exactMinor(persisted, currency), currency),
    });
  }
  return rows;
}
function reportCoverage(coverage: ReportExpenseCoverage): string {
  if (coverage === 'complete') return 'All visible pages loaded; only explicitly shared, non-archived records included.';
  if (coverage === 'partial') return 'Partial loaded pages only. Not a complete expense ledger.';
  return 'Expense rows unavailable; not evidence of zero expenses.';
}
function balanceLabel(row: TripReportMemberBalanceRow, currency: string | null): string {
  const net = row.outstandingNet;
  if (net === null) return 'Outstanding unavailable';
  return net > 0 ? 'Gets back ' + money(net,currency) : net < 0 ? 'Owes ' + money(-net,currency) : 'Settled (snapshot)';
}
function preSettlementLabel(row: TripReportMemberBalanceRow, currency: string | null): string {
  const net = row.preSettlementNet;
  return net === null ? 'Unavailable' : (net >= 0 ? '+' : '-') + money(Math.abs(net),currency);
}
function reportStatus(trip: ITrip): string {
  return trip.status === 'completed' ? 'Trip completion report' : 'Trip report (not confirmed completed)';
}
function reportReconciliation(trip: ITrip, state?: SpendReconciliationState): SpendReconciliationState {
  if (!state || (state.status === 'ready' && state.reconciliation.currency !== currentCurrency(trip))) return {status:'unavailable'};
  return state;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function buildTripTextReport(
  trip: ITrip,
  expenses: IExpense[] = [],
  options?: TripReportOptions,
): string {
  const currency = currentCurrency(trip);
  const reportedTotal = major(exactMinor(trip.totalSpentBase ?? trip.spentBase,currency),currency);
  const budget = major(exactMinor(trip.totalBudget ?? trip.budget,currency),currency);
  const coverage = options?.expenseCoverage ?? 'partial';
  const rows = reportExpenses(trip,expenses,coverage);
  const settlement = verifiedTripSettlement(trip,options?.settlement);
  const lines = [
    `*${trip.title} - ${reportStatus(trip)}*`,
    formatDateRange(trip.startDate,trip.endDate),
    `Base currency: ${currency ?? 'Unavailable'}`,
    '', `TOTAL SPENT (REPORTED): ${money(reportedTotal,currency)}`,
    'Reported totals are distinct from verified shared spend.',
    `BUDGET: ${budget === null ? 'Unavailable' : money(budget,currency)}`,
    '', '--- SHARED SPEND RECONCILIATION ---',
    ...buildReconciliationReportLines(reportReconciliation(trip,options?.reconciliation),trip.stops),
    '', `--- SHARED LOADED EXPENSE RECORDS (${rows.length}) ---`,
    reportCoverage(coverage),
    ...rows.map(row=>`• ${row.title} (${row.category}) — ${money(row.amount,currency)} · ${row.date}`),
    '', '--- REPORTED STOPS BREAKDOWN ---',
  ];
  if (trip.stops?.length) {
    for (const stop of trip.stops) {
      const localCurrency = validOverviewCurrency(stop.currency);
      const localAmount = major(exactMinor(stop.totalSpentLocal,localCurrency),localCurrency);
      const baseAmount = major(exactMinor(stop.totalSpentBase,currency),currency);
      const count = typeof stop.expenseCount === 'number' && Number.isSafeInteger(stop.expenseCount) && stop.expenseCount>=0 ? String(stop.expenseCount) : 'Unavailable';
      lines.push(`• ${getStopDisplayLabel(stop,trip.title)} — ${localAmount===null?'Unavailable':localAmount.toLocaleString()+' '+localCurrency} (${money(baseAmount,currency)}) • ${count} expenses`);
    }
  } else lines.push('No stops added.');
  lines.push('', settlement.ready ? '--- MEMBER BALANCES (SETTLE UP OUTSTANDING) ---' : '--- MEMBER BALANCES (NET BEFORE SETTLEMENTS; CURRENT OUTSTANDING UNAVAILABLE) ---',
    `Confirmed transfers recorded: ${money(settlement.confirmed,currency)}`,
    `Outstanding transfers: ${money(settlement.outstanding,currency)}`);
  for (const row of resolveTripReportMemberBalances(trip,options?.settlement)) {
    lines.push(`• ${row.name}: ${balanceLabel(row,currency)} (Paid: ${money(row.paidBase,currency)} | Expense share: ${money(row.shareBase,currency)} | Net before settlements: ${preSettlementLabel(row,currency)})`);
  }
  lines.push('', 'Generated with Wakeru');
  return lines.join('\n');
}

export function buildTripHtmlReport(
  trip: ITrip,
  expenses: IExpense[] = [],
  options?: TripReportOptions,
): string {
  const currency = currentCurrency(trip);
  const reportedSpend = money(major(exactMinor(trip.totalSpentBase ?? trip.spentBase,currency),currency),currency);
  const budget = major(exactMinor(trip.totalBudget ?? trip.budget,currency),currency);
  const coverage = options?.expenseCoverage ?? 'partial';
  const rows = reportExpenses(trip,expenses,coverage);
  const reconciliationHtml = buildReconciliationReportLines(reportReconciliation(trip,options?.reconciliation),trip.stops)
    .map(line=>`<p>${escapeHtml(line)}</p>`).join('');
  const settlement = verifiedTripSettlement(trip,options?.settlement);
  const expensesHtml = rows.length ? rows.map(row=>`
    <div class="list-item"><div class="item-left"><div>
      <div class="item-title">${escapeHtml(row.title)}</div>
      <div class="item-subtitle">${escapeHtml(row.category)} &bull; Paid by ${escapeHtml(row.paidBy)} &bull; ${escapeHtml(row.date)}</div>
    </div></div><div class="item-right"><div class="item-amount">${escapeHtml(money(row.amount,currency))}</div></div></div>`).join('') : '<div class="empty">No verified shared expense rows in this report.</div>';
  const stopsHtml = trip.stops?.length ? trip.stops.map(stop=>{
    const localCurrency=validOverviewCurrency(stop.currency);
    const localAmount=major(exactMinor(stop.totalSpentLocal,localCurrency),localCurrency);
    const baseAmount=major(exactMinor(stop.totalSpentBase,currency),currency);
    const count=typeof stop.expenseCount==='number'&&Number.isSafeInteger(stop.expenseCount)&&stop.expenseCount>=0?String(stop.expenseCount):'Unavailable';
    return `<div class="list-item"><div class="item-left"><div>
      <div class="item-title">${escapeHtml(getStopDisplayLabel(stop,trip.title))}</div>
      <div class="item-subtitle">${count} expenses</div>
    </div></div><div class="item-right"><div class="item-amount">${escapeHtml(money(localAmount,localCurrency))}</div>
    <div class="item-subtitle">${escapeHtml(money(baseAmount,currency))}</div></div></div>`;
  }).join('') : '<div class="empty">No stops added yet</div>';
  const membersHtml=resolveTripReportMemberBalances(trip,options?.settlement).map(row=>{
    const net=row.outstandingNet;
    const badgeClass=net===null?'unavailable':net>0?'gets-back':net<0?'owes':'settled';
    return `<div class="list-item"><div class="item-left"><div>
      <div class="item-title">${escapeHtml(row.name)}</div>
      <div class="item-subtitle">Paid: ${escapeHtml(money(row.paidBase,currency))} &bull; Expense share: ${escapeHtml(money(row.shareBase,currency))} &bull; Net before settlements: ${escapeHtml(preSettlementLabel(row,currency))}</div>
    </div></div><div class="item-right"><span class="badge ${badgeClass}">${escapeHtml(balanceLabel(row,currency))}</span></div></div>`;
  }).join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(trip.title)} — Wakeru Report</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #f8fafc; color: #0f172a; padding: 32px; margin: 0; }
    .container { max-width: 780px; margin: 0 auto; }
    .header { background: linear-gradient(135deg, #087f70, #066758); color: #fff; padding: 32px; border-radius: 20px; margin-bottom: 24px; text-align: center; }
    .title { font-size: 28px; font-weight: 800; margin: 0 0 8px; }
    .date { font-size: 14px; opacity: 0.92; }
    .summary-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 24px; }
    .stat-box { background: #fff; padding: 18px; border-radius: 16px; border: 1px solid #e2e8f0; text-align: center; }
    .stat-label { font-size: 11px; color: #64748b; text-transform: uppercase; font-weight: 700; letter-spacing: 0.08em; margin-bottom: 6px; }
    .stat-value { font-size: 24px; font-weight: 800; color: #0f172a; }
    .card { background: #fff; border-radius: 16px; padding: 22px; margin-bottom: 20px; border: 1px solid #e2e8f0; }
    .section-title { font-size: 17px; font-weight: 700; margin: 0 0 16px; padding-bottom: 10px; border-bottom: 1px solid #f1f5f9; }
    .list-item { display: flex; justify-content: space-between; align-items: center; padding: 12px 0; border-bottom: 1px solid #f1f5f9; gap: 12px; }
    .list-item:last-child { border-bottom: none; padding-bottom: 0; }
    .item-left { display: flex; align-items: center; gap: 12px; }
    .item-emoji, .avatar-fallback { width: 40px; height: 40px; border-radius: 12px; background: #f1f5f9; display: grid; place-items: center; font-weight: 700; font-size: 16px; }
    .item-title { font-weight: 700; font-size: 14px; }
    .item-subtitle { font-size: 12px; color: #64748b; margin-top: 2px; }
    .item-right { text-align: right; }
    .item-amount { font-weight: 700; font-size: 15px; }
    .badge { display: inline-block; padding: 4px 10px; border-radius: 9999px; font-size: 12px; font-weight: 700; }
    .badge.gets-back { background: #dcfce7; color: #166534; }
    .badge.owes { background: #fee2e2; color: #991b1b; }
    .badge.unavailable { background: #fff7ed; color: #9a3412; }
    .badge.settled { background: #f1f5f9; color: #475569; }
    .empty { color: #64748b; font-size: 13px; padding: 8px 0; }
    .footer { text-align: center; margin-top: 28px; font-size: 12px; color: #64748b; }
    @media print { body { background: #fff; padding: 0; } }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1 class="title">${escapeHtml(trip.title)}</h1>
      <div class="date">${escapeHtml(reportStatus(trip))} &bull; ${escapeHtml(formatDateRange(trip.startDate, trip.endDate))} &bull; Base currency: ${escapeHtml(currency??'Unavailable')}</div>
    </div>
    <div class="summary-grid">
      <div class="stat-box">
        <div class="stat-label">Reported Trip Spent</div>
        <div class="stat-value">${escapeHtml(reportedSpend)}</div>
      </div>
      <div class="stat-box">
        <div class="stat-label">Trip Budget</div>
        <div class="stat-value">${escapeHtml(money(budget,currency))}</div>
      </div>
    </div>
    <p class="empty">Reported totals are distinct from verified shared spend.</p>
    ${reconciliationHtml ? `<div class="card"><h2 class="section-title">Shared Spend Reconciliation</h2>${reconciliationHtml}</div>` : ''}
    <div class="card">
      <h2 class="section-title">Shared Loaded Expense Records (${rows.length})</h2>
      <p class="empty">${escapeHtml(reportCoverage(coverage))}</p>
      ${expensesHtml}
    </div>
    <div class="card">
      <h2 class="section-title">Reported Stops Breakdown</h2>
      ${stopsHtml}
    </div>
    <div class="card">
      <h2 class="section-title">${settlement.ready ? 'Member Balances (Outstanding · Settle Up)' : 'Member Balances (Before Settlements; Current Outstanding Unavailable)'}</h2>
      <p>Confirmed transfers recorded: ${escapeHtml(money(settlement.confirmed,currency))}</p>
      <p>Outstanding transfers: ${escapeHtml(money(settlement.outstanding,currency))}</p>
      ${membersHtml}
    </div>
    <div class="footer">Generated with Wakeru</div>
  </div>
</body>
</html>`;
}

/**
 * Same-tab hidden-iframe PDF print (WAK-15) so browser popup blockers never show a blank popup.
 */
export function printTripReportPdf(
  trip: ITrip,
  expenses: IExpense[] = [],
  options?: TripReportOptions,
): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  const html = buildTripHtmlReport(trip, expenses, options);
  try {
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const frameDoc = iframe.contentDocument || iframe.contentWindow?.document;
    const frameWin = iframe.contentWindow;
    if (!frameDoc || !frameWin) {
      document.body.removeChild(iframe);
      return false;
    }

    frameDoc.open();
    frameDoc.write(html);
    frameDoc.close();

    window.setTimeout(() => {
      try {
        frameWin.focus();
        frameWin.print();
      } finally {
        window.setTimeout(() => {
          if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
        }, 1_500);
      }
    }, 200);
    return true;
  } catch {
    return false;
  }
}

export function downloadTripReportFile(
  trip: ITrip,
  expenses: IExpense[] = [],
  options?: TripReportOptions,
): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const html = buildTripHtmlReport(trip, expenses, options);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safeName = (trip.title || 'trip').toLowerCase().replace(/[^a-z0-9]+/g, '_');
  link.href = url;
  link.download = `${safeName}_report.html`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
