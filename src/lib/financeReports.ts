export type CurrencyReport<T> = (T | { currency: null; summary: { netSavings: null } }) & {
  currency?: string | null;
  byCurrency?: Array<T & { currency: string }>;
};

export function selectReport<T extends { summary: { netSavings: number } }>(
  report: CurrencyReport<T> | undefined,
  currency: string,
): (T & { currency?: string | null }) | undefined {
  const rows = report?.byCurrency;
  if (rows?.length) return rows.find((row) => row.currency === currency) ?? rows[0];
  if (!report || report.summary.netSavings === null || !Number.isFinite(report.summary.netSavings)) return undefined;
  return report as T & { currency?: string | null };
}

export function reportPeriod(scope: 'monthly' | 'yearly', month: string, year: string) {
  const period = scope === 'yearly' ? year : month;
  const [y, m = 12] = period.split('-').map(Number);
  return {
    period,
    startDate: period + (scope === 'yearly' ? '-01-01' : '-01') + 'T00:00:00.000Z',
    endDate: new Date(Date.UTC(y, m, 0, 23, 59, 59, 999)).toISOString(),
  };
}

export function transactionTotals(
  transactions: Array<{ type: string; amount: number; myShare?: number; currency?: string; localCurrency?: string }>,
  fallback: string,
) {
  const totals = new Map<string, { inflow: number; outflow: number }>();
  for (const tx of transactions) {
    const currency = tx.currency || tx.localCurrency || fallback;
    const row = totals.get(currency) ?? { inflow: 0, outflow: 0 };
    const credit = ['income', 'repayment', 'settlement_received', 'borrowed'].includes(tx.type);
    row[credit ? 'inflow' : 'outflow'] += tx.myShare ?? tx.amount;
    totals.set(currency, row);
  }
  return Array.from(totals, ([currency, row]) => ({ currency, ...row, net: row.inflow - row.outflow }));
}
