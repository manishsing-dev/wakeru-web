import { ITrip } from '@/types/trip.types';
import { IExpense } from '@/types/expense.types';
import { ISettlement, MemberBalance } from '@/types/settlement.types';
import { formatCurrency } from './formatters';

export type CsvPrimitive = string | number | boolean | null | undefined;

/**
 * Escapes a single cell value according to RFC-4180 CSV rules.
 */
export function escapeCsvCell(value: CsvPrimitive): string {
  if (value === null || value === undefined) return '""';
  const str = String(value);
  return `"${str.replace(/"/g, '""')}"`;
}

/**
 * Triggers a browser download of an RFC-4180 CSV file from generic headers and rows.
 */
export function downloadCsvRows(
  filename: string,
  headers: string[],
  rows: CsvPrimitive[][],
): void {
  if (typeof window === 'undefined') return;
  const headerLine = headers.map((h) => escapeCsvCell(h)).join(',');
  const dataLines = rows.map((row) => row.map((cell) => escapeCsvCell(cell)).join(','));
  const csvContent = [headerLine, ...dataLines].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safeName = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  link.setAttribute('href', url);
  link.setAttribute('download', safeName);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Pure RFC-4180 CSV parser handling quoted fields, embedded commas, escaped double quotes,
 * and CRLF/LF line endings without external dependencies.
 */
export function parseCsvText(csvText: string): {
  headers: string[];
  rows: Array<Record<string, string>>;
} {
  const input = csvText.replace(/^\uFEFF/, '');
  const matrix: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    const next = input[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentCell.trim());
      currentCell = '';
    } else if (ch === '\r' && next === '\n') {
      currentRow.push(currentCell.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        matrix.push(currentRow);
      }
      currentRow = [];
      currentCell = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      currentRow.push(currentCell.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        matrix.push(currentRow);
      }
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += ch;
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    if (currentRow.some((cell) => cell.length > 0)) {
      matrix.push(currentRow);
    }
  }

  if (matrix.length === 0) {
    return { headers: [], rows: [] };
  }

  const headers = matrix[0].map((h) => h.trim());
  const rows = matrix.slice(1).map((cols) => {
    const record: Record<string, string> = {};
    headers.forEach((header, idx) => {
      if (header) {
        record[header] = cols[idx] ?? '';
      }
    });
    return record;
  });

  return { headers, rows };
}

/**
 * Generates and triggers a browser download of an RFC-4180 compliant CSV spreadsheet
 * containing all trip expenses, line items, and split allocations.
 */
export function exportExpensesToCsv(trip: ITrip, expenses: IExpense[]): void {
  if (typeof window === 'undefined') return;

  const headers = [
    'Expense ID',
    'Date',
    'Title',
    'Category',
    'Amount',
    'Currency',
    'Paid By',
    'Split Type',
    'Participants Count',
    'Notes',
  ];

  const rows = expenses.map((e) => [
    e._id || e.id || '',
    e.date || '',
    e.title || '',
    e.category || 'other',
    e.amount.toFixed(2),
    e.currency || trip.currency || 'INR',
    e.paidByName || e.paidBy || '',
    e.splitType || 'EQUAL',
    e.splitCount ?? (Array.isArray(e.splits) ? e.splits.length : 0),
    e.notes || '',
  ]);

  const sanitizedTitle = (trip.title || 'trip').toLowerCase().replace(/[^a-z0-9]/g, '_');
  downloadCsvRows(
    `${sanitizedTitle}_expenses_${new Date().toISOString().split('T')[0]}.csv`,
    headers,
    rows,
  );
}

/**
 * Generates formatted text summary ready for 1-click clipboard copy or WhatsApp group sharing.
 */
export function generateWhatsAppSettlementSummary(
  trip: ITrip,
  settlement: ISettlement,
  balances: MemberBalance[],
): string {
  const currency = trip.currency || 'INR';
  const totalSpend = trip.spentBase || 0;
  const safeBalances = Array.isArray(balances) ? balances : [];
  const memberCount = Array.isArray(trip.members) ? trip.members.length : 0;

  const lines: string[] = [
    `✈️ *${trip.title || 'Trip'} — Expense & Settlement Ledger*`,
    `📍 Destination: ${trip.destination}`,
    `💰 Total Group Spend: ${formatCurrency(totalSpend, currency)}`,
    `👥 Group Size: ${memberCount} companions`,
    '',
    `📊 *Member Balances:*`,
  ];

  safeBalances.forEach((b) => {
    const net = b.netBalance;
    const sign = net > 0 ? '+ (Owed)' : net < 0 ? '- (Owes)' : '(Settled)';
    lines.push(
      `• ${b.userName}: Paid ${formatCurrency(b.totalPaid, currency)} | Net: ${formatCurrency(Math.abs(net), currency)} ${sign}`,
    );
  });

  lines.push('');
  lines.push(`⚡ *Optimized Settlements (Min-Cash-Flow):*`);

  if (!settlement?.transactions || settlement.transactions.length === 0) {
    lines.push('🎉 All debts are completely settled up!');
  } else {
    settlement.transactions.forEach((tx, idx) => {
      const statusIcon = tx.status === 'CONFIRMED' ? '✅' : '⏳';
      const upiText = tx.toUserUpi ? ` (UPI: ${tx.toUserUpi})` : '';
      lines.push(
        `${idx + 1}. ${tx.fromUserName} ➔ ${tx.toUserName}: ${formatCurrency(tx.amount, tx.currency)}${upiText} [${statusIcon} ${tx.status}]`,
      );
    });
  }

  lines.push('');
  lines.push(
    `Shared via TripSplit 🌴 View live hub at: https://tripsplit.app/trips/${trip._id || trip.id}`,
  );

  return lines.join('\n');
}
