import { getStopDisplayLabel } from '@/app/(traveler)/trips/[id]/tripDestinationUtils';
import { formatCurrency, formatDate, formatDateRange } from '@/lib/formatters';
import type { IExpense } from '@/types/expense.types';
import type { ISettlement } from '@/types/settlement.types';
import type { ITrip, ITripMember } from '@/types/trip.types';
import { buildReconciliationReportLines, type SpendReconciliationState } from './spendReconciliation';

export interface TripReportOptions {
  settlement?: ISettlement | null;
  reconciliation?: SpendReconciliationState;
}

export interface TripReportMemberBalanceRow {
  userId: string;
  name: string;
  paidBase: number;
  shareBase: number;
  preSettlementNet: number;
  outstandingNet: number;
  balanceSource: 'settlement' | 'expense_fallback';
}

interface SettlementPartyRef {
  _id?: string;
  id?: string;
  userId?: string;
  firebaseUid?: string;
  displayName?: string;
  name?: string;
}

function getSafeNum(value: unknown): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
}

function getPartyCandidateIds(party: unknown, explicitId?: string): string[] {
  const ids: string[] = [];
  if (explicitId) ids.push(explicitId.trim());
  if (typeof party === 'string' && party.trim()) {
    ids.push(party.trim());
  } else if (party && typeof party === 'object') {
    const obj = party as SettlementPartyRef;
    [obj.firebaseUid, obj.userId, obj._id, obj.id].forEach((candidate) => {
      if (candidate && String(candidate).trim()) {
        ids.push(String(candidate).trim());
      }
    });
  }
  return Array.from(new Set(ids));
}

function getPartyName(party: unknown, explicitName?: string): string {
  if (explicitName && explicitName.trim()) return explicitName.trim();
  if (party && typeof party === 'object') {
    const obj = party as SettlementPartyRef;
    if (obj.displayName?.trim()) return obj.displayName.trim();
    if (obj.name?.trim()) return obj.name.trim();
  }
  return '';
}

function findMatchingMemberIndex(
  members: ITripMember[],
  candidateIds: string[],
  partyName: string,
): number {
  if (candidateIds.length > 0) {
    const byId = members.findIndex((member) => {
      const mRecord = member as ITripMember & { firebaseUid?: string };
      const memberIds = [member.userId, member.id, mRecord.firebaseUid]
        .filter(Boolean)
        .map((v) => String(v).trim());
      return candidateIds.some((id) => memberIds.includes(id));
    });
    if (byId !== -1) return byId;
  }
  const normalizedName = partyName.trim().toLowerCase();
  if (!normalizedName) return -1;
  return members.findIndex(
    (member) =>
      (member.displayName || member.name || '').trim().toLowerCase() ===
      normalizedName,
  );
}

/**
 * Resolves each member's outstanding balance directly from the active Settle Up
 * snapshot (unconfirmed transfers) when available, while keeping gross expense
 * paid/share totals separate so confirmed payments are never miscounted.
 */
export function resolveTripReportMemberBalances(
  trip: ITrip,
  settlement?: ISettlement | null,
): TripReportMemberBalanceRow[] {
  const members = Array.isArray(trip.members) ? trip.members : [];
  const hasSettlementSnapshot = Boolean(
    settlement && Array.isArray(settlement.transactions),
  );

  const outstandingByMemberIndex = new Map<number, number>();
  if (hasSettlementSnapshot && settlement) {
    for (const tx of settlement.transactions) {
      if (String(tx.status || 'pending').toLowerCase() === 'confirmed') {
        continue;
      }
      const amount = getSafeNum(tx.amountBase ?? tx.amount);
      if (amount <= 0) continue;

      const rawTx = tx as unknown as {
        from?: unknown;
        to?: unknown;
        fromName?: string;
        toName?: string;
      };
      const fromIdx = findMatchingMemberIndex(
        members,
        getPartyCandidateIds(rawTx.from, tx.fromUserId),
        getPartyName(rawTx.from, tx.fromUserName || rawTx.fromName),
      );
      const toIdx = findMatchingMemberIndex(
        members,
        getPartyCandidateIds(rawTx.to, tx.toUserId),
        getPartyName(rawTx.to, tx.toUserName || rawTx.toName),
      );

      if (fromIdx !== -1) {
        outstandingByMemberIndex.set(
          fromIdx,
          (outstandingByMemberIndex.get(fromIdx) ?? 0) - amount,
        );
      }
      if (toIdx !== -1) {
        outstandingByMemberIndex.set(
          toIdx,
          (outstandingByMemberIndex.get(toIdx) ?? 0) + amount,
        );
      }
    }
  }

  return members.map((member, index) => {
    const paidBase = getSafeNum(member.totalPaidBase);
    const shareBase = getSafeNum(member.totalOwesBase);
    const preSettlementNet = paidBase - shareBase;
    const outstandingNet = hasSettlementSnapshot
      ? outstandingByMemberIndex.get(index) ?? 0
      : preSettlementNet;
    return {
      userId: member.userId || member.id || `member_${index}`,
      name: member.displayName || member.name || 'Traveler',
      paidBase,
      shareBase,
      preSettlementNet,
      outstandingNet,
      balanceSource: hasSettlementSnapshot ? 'settlement' : 'expense_fallback',
    };
  });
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
  const currency = trip.baseCurrency || trip.currency || 'INR';
  const reportedTotal = trip.totalSpentBase ?? trip.spentBase;
  const reportedSpend = typeof reportedTotal === 'number' && Number.isFinite(reportedTotal)
    ? formatCurrency(reportedTotal, currency) : 'Unavailable';
  const budget = trip.totalBudget ?? trip.budget;

  const lines: string[] = [
    `*${trip.title} - Trip Report*`,
    formatDateRange(trip.startDate, trip.endDate),
    '',
    `TOTAL SPENT (REPORTED): ${reportedSpend}`,
  ];

  if (budget && budget > 0) {
    lines.push(`BUDGET: ${formatCurrency(budget, currency)}`);
  }

  if (options?.reconciliation) {
    lines.push('', '--- SHARED SPEND RECONCILIATION ---', ...buildReconciliationReportLines(options.reconciliation,trip.stops));
  }
  if (expenses.length > 0) {
    lines.push('', `--- LOADED EXPENSE RECORDS (${expenses.length}) ---`);
    const categoryMap = new Map<string, number>();
    for (const exp of expenses) {
      const amt = getSafeNum(exp.amountBase ?? exp.convertedAmountBase ?? exp.amount);
      const cat = exp.category || 'other';
      categoryMap.set(cat, (categoryMap.get(cat) ?? 0) + amt);
      lines.push(
        `• ${exp.title} (${cat}) — ${formatCurrency(amt, currency)} · ${exp.date ? formatDate(exp.date) : ''}`,
      );
    }
    const topCategories = [...categoryMap.entries()].sort((a, b) => b[1] - a[1]);
    if (topCategories.length > 0) {
      lines.push(
        `Top Category: ${topCategories[0][0]} (${formatCurrency(topCategories[0][1], currency)})`,
      );
    }
  }

  lines.push('', '--- REPORTED STOPS BREAKDOWN ---');
  if (trip.stops?.length) {
    for (const stop of trip.stops) {
      const localAmt = getSafeNum(stop.totalSpentLocal);
      const baseAmt = getSafeNum(stop.totalSpentBase);
      const stopCur = stop.currency || currency;
      const expCount = getSafeNum(stop.expenseCount);
      lines.push(
        `• ${stop.emoji ? `${stop.emoji} ` : ''}${getStopDisplayLabel(stop, trip.title)} — ${localAmt.toLocaleString()} ${stopCur} (${formatCurrency(baseAmt, currency)}) • ${expCount} expenses`,
      );
    }
  } else {
    lines.push('No stops added.');
  }

  const memberBalances = resolveTripReportMemberBalances(
    trip,
    options?.settlement,
  );
  const usingSettlement = memberBalances.some(
    (b) => b.balanceSource === 'settlement',
  );
  lines.push(
    '',
    usingSettlement
      ? '--- MEMBER BALANCES (SETTLE UP OUTSTANDING) ---'
      : '--- MEMBER BALANCES (NET BEFORE SETTLEMENTS) ---',
  );
  for (const row of memberBalances) {
    const net = row.outstandingNet;
    const status =
      net > 0.005
        ? `Gets back ${formatCurrency(net, currency)}`
        : net < -0.005
          ? `Owes ${formatCurrency(Math.abs(net), currency)}`
          : 'Settled';
    const preNetDiffers =
      Math.abs(row.outstandingNet - row.preSettlementNet) > 0.005;
    const preNetLabel = preNetDiffers
      ? ` | Net before settlements: ${row.preSettlementNet >= 0 ? '+' : '-'}${formatCurrency(Math.abs(row.preSettlementNet), currency)}`
      : '';
    lines.push(
      `• ${row.name}: ${status} (Paid: ${formatCurrency(row.paidBase, currency)} | Expense share: ${formatCurrency(row.shareBase, currency)}${preNetLabel})`,
    );
  }

  lines.push('', 'Generated with Wakeru');
  return lines.join('\n');
}

export function buildTripHtmlReport(
  trip: ITrip,
  expenses: IExpense[] = [],
  options?: TripReportOptions,
): string {
  const currency = trip.baseCurrency || trip.currency || 'INR';
  const reportedTotal = trip.totalSpentBase ?? trip.spentBase;
  const reportedSpend = typeof reportedTotal === 'number' && Number.isFinite(reportedTotal)
    ? formatCurrency(reportedTotal, currency) : 'Unavailable';
  const budget = trip.totalBudget ?? trip.budget;

  const reconciliationHtml = options?.reconciliation ? buildReconciliationReportLines(options.reconciliation,trip.stops).map(line=>`<p>${escapeHtml(line)}</p>`).join('') : null;

  const expensesHtml = expenses.length
    ? expenses
        .map((exp) => {
          const amt = getSafeNum(exp.amountBase ?? exp.convertedAmountBase ?? exp.amount);
          const cat = escapeHtml(exp.category || 'other');
          const paidBy = escapeHtml(exp.paidByName || 'Member');
          return `
            <div class="list-item">
              <div class="item-left">
                <div>
                  <div class="item-title">${escapeHtml(exp.title || 'Expense')}</div>
                  <div class="item-subtitle">${cat} &bull; Paid by ${paidBy}${exp.date ? ` &bull; ${escapeHtml(formatDate(exp.date))}` : ''}</div>
                </div>
              </div>
              <div class="item-right">
                <div class="item-amount">${escapeHtml(formatCurrency(amt, currency))}</div>
              </div>
            </div>`;
        })
        .join('')
    : '<div class="empty">No expenses logged yet</div>';

  const stopsHtml = trip.stops?.length
    ? trip.stops
        .map((stop) => {
          const localAmt = getSafeNum(stop.totalSpentLocal);
          const baseAmt = getSafeNum(stop.totalSpentBase);
          const stopCur = escapeHtml(stop.currency || currency);
          const expCount = getSafeNum(stop.expenseCount);
          const emoji = escapeHtml(stop.emoji || '📍');
          const name = escapeHtml(getStopDisplayLabel(stop, trip.title));
          return `
            <div class="list-item">
              <div class="item-left">
                <span class="item-emoji">${emoji}</span>
                <div>
                  <div class="item-title">${name}</div>
                  <div class="item-subtitle">${expCount} expenses</div>
                </div>
              </div>
              <div class="item-right">
                <div class="item-amount">${localAmt.toLocaleString()} ${stopCur}</div>
                <div class="item-subtitle">${escapeHtml(formatCurrency(baseAmt, currency))}</div>
              </div>
            </div>`;
        })
        .join('')
    : '<div class="empty">No stops added yet</div>';

  const memberBalances = resolveTripReportMemberBalances(
    trip,
    options?.settlement,
  );
  const usingSettlement = memberBalances.some(
    (b) => b.balanceSource === 'settlement',
  );
  const membersHtml = memberBalances
    .map((row) => {
      const net = row.outstandingNet;
      const initial = escapeHtml(row.name.slice(0, 1).toUpperCase());
      let badgeClass = 'settled';
      let badgeText = 'Settled';
      if (net > 0.005) {
        badgeClass = 'gets-back';
        badgeText = `Gets back ${formatCurrency(net, currency)}`;
      } else if (net < -0.005) {
        badgeClass = 'owes';
        badgeText = `Owes ${formatCurrency(Math.abs(net), currency)}`;
      }
      const preNetDiffers =
        Math.abs(row.outstandingNet - row.preSettlementNet) > 0.005;
      const preNetSuffix = preNetDiffers
        ? ` &bull; Net before settlements: ${row.preSettlementNet >= 0 ? '+' : '-'}${escapeHtml(formatCurrency(Math.abs(row.preSettlementNet), currency))}`
        : '';
      return `
        <div class="list-item">
          <div class="item-left">
            <span class="avatar-fallback">${initial}</span>
            <div>
              <div class="item-title">${escapeHtml(row.name)}</div>
              <div class="item-subtitle">Paid: ${escapeHtml(formatCurrency(row.paidBase, currency))} &bull; Expense share: ${escapeHtml(formatCurrency(row.shareBase, currency))}${preNetSuffix}</div>
            </div>
          </div>
          <div class="item-right">
            <span class="badge ${badgeClass}">${escapeHtml(badgeText)}</span>
          </div>
        </div>`;
    })
    .join('');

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
      <div class="date">${escapeHtml(formatDateRange(trip.startDate, trip.endDate))}</div>
    </div>
    <div class="summary-grid">
      <div class="stat-box">
        <div class="stat-label">Reported Trip Spent</div>
        <div class="stat-value">${escapeHtml(reportedSpend)}</div>
      </div>
      <div class="stat-box">
        <div class="stat-label">Trip Budget</div>
        <div class="stat-value">${budget && budget > 0 ? escapeHtml(formatCurrency(budget, currency)) : 'Not set'}</div>
      </div>
    </div>
    ${reconciliationHtml ? `<div class="card"><h2 class="section-title">Shared Spend Reconciliation</h2>${reconciliationHtml}</div>` : ''}
    <div class="card">
      <h2 class="section-title">Loaded Expense Records (${expenses.length})</h2>
      ${expensesHtml}
    </div>
    <div class="card">
      <h2 class="section-title">Reported Stops Breakdown</h2>
      ${stopsHtml}
    </div>
    <div class="card">
      <h2 class="section-title">${usingSettlement ? 'Member Balances (Outstanding · Settle Up)' : 'Member Balances (Before Settlements)'}</h2>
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
