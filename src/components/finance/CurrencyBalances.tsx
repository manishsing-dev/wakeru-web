import type { DashboardCurrencyBalance } from '@/api/dashboard';
import { formatCurrency } from '@/lib/formatters';

export function CurrencyBalances({ groups }: { groups: DashboardCurrencyBalance[] }) {
  return (
    <section className="space-y-3 rounded-xl border p-4 tabular-nums">
      <h2 className="font-bold">Balances by currency</h2>
      {groups.length === 0 && <p>Open a trip to review balances in its currency.</p>}
      {groups.map(({ baseCurrency, totalOwed, totalLent, netBalance }) => (
        <div key={baseCurrency}>
          <strong>{baseCurrency} · Net {formatCurrency(netBalance, baseCurrency)}</strong>
          <p>You owe {formatCurrency(totalOwed, baseCurrency)} · You’ll receive {formatCurrency(totalLent, baseCurrency)}</p>
        </div>
      ))}
    </section>
  );
}
