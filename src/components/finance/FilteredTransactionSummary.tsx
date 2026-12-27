import { formatCurrency } from '@/lib/formatters';
import { resolveFilteredTransactionSummary, type SummaryField, type TransactionSummaryAmounts } from '@/lib/financeTransactionSummary';

const labels: ReadonlyArray<[SummaryField,string]> = [
  ['totalIncome','Income'],['totalExpense','Expense'],['netAmount','Net (income − expense)'],
  ['totalLent','Lent'],['totalBorrowed','Borrowed'],['totalRepaid','Repaid'],
];

function Amounts({currency, amounts, label}:{currency:string;amounts:TransactionSummaryAmounts;label:string}) {
  return (
    <section aria-label={label} className="space-y-1">
      <h3 className="text-xs font-semibold">{label}</h3>
      <dl className="grid grid-cols-2 gap-x-2 gap-y-1 sm:grid-cols-3 xl:grid-cols-6 tabular-nums">
        {labels.map(([field,title])=>(
          <div className="min-w-0" key={field}>
            <dt className="text-xs" style={{color:'var(--token-semantic-colors-text-secondary)'}}>{title}</dt>
            <dd className="font-semibold text-sm break-words">{formatCurrency(amounts[field],currency)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function FilteredTransactionSummary({summary,total,loading,unavailable}:{summary:unknown;total?:number;loading:boolean;unavailable:boolean}) {
  const state = resolveFilteredTransactionSummary(summary,total);
  const displayGroups = state.status === 'unavailable' ? state.groups : [];
  return (
    <section aria-label="Filtered transaction summary" className="space-y-2 tabular-nums">
      <h2 className="text-sm font-semibold">Filtered totals · All matching transactions</h2>
      {loading ? <p role="status" className="text-xs">Loading filtered totals…</p> :
        unavailable ? <p role="status" className="text-xs">Filtered totals unavailable. Retry the ledger.</p> :
        <>
          {state.combined ? <Amounts
            currency={state.combined.currency}
            amounts={state.combined.amounts}
            label={state.status === 'converted' ? `Converted to ${state.combined.currency}` : state.status === 'empty' ? `${state.combined.currency} · No matching transactions` : state.combined.currency}
          /> : <p role="status" className="text-xs">Combined total unavailable. Amounts cannot be combined without verified currency conversion.</p>}
          {state.status === 'converted' && <p className="text-xs" style={{color:'var(--token-semantic-colors-text-secondary)'}}>
            FX source: {state.source === 'cache' ? 'Cached rates' : 'Frankfurter'}{state.rateDate ? ` · Rate date: ${state.rateDate}` : ''}
          </p>}
          {displayGroups.length > 0 && <div className="space-y-2 md:max-h-36 md:overflow-y-auto" tabIndex={0} aria-label="Source currency totals">
            {displayGroups.map(group=><Amounts key={group.currency} currency={group.currency} amounts={group.amounts} label={`${group.currency} · Source currency`}/>)}
          </div>}
          {state.status === 'converted' && state.groups.length > 0 && <details>
            <summary className="cursor-pointer text-xs font-medium">View source currency totals</summary>
            <div className="mt-2 space-y-2 md:max-h-36 md:overflow-y-auto">
              {state.groups.map(group=><Amounts key={group.currency} currency={group.currency} amounts={group.amounts} label={`${group.currency} · Source currency`}/>)}
            </div>
          </details>}
        </>}
    </section>
  );
}
