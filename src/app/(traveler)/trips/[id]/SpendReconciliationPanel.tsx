'use client';

import { Card } from '@/design-system/components/Card';
import { Button } from '@/design-system/components/Button';
import { Typography } from '@/design-system/components/Typography';
import {
  reconciliationRows, reconciliationWarning, reconciliationGroupRows, SPEND_RECONCILIATION_BASIS, SPEND_RECONCILIATION_NOTE,
  type SpendReconciliationState,
} from '@/lib/spendReconciliation';

export function SpendReconciliationPanel({state,stops,onRetry}: {
  state:SpendReconciliationState;
  stops?:Array<{_id?:string;id?:string;name?:string}>;
  onRetry?:()=>void;
}) {
  if(state.status!=='ready')return (
    <Card variant="outlined" padding="md" className="space-y-2" role="region" aria-label="Shared spend reconciliation">
      <Typography variant="subtitle" weight="bold">Shared spend reconciliation</Typography>
      <p role="status" className="text-sm">{state.status==='loading'?'Loading verified reconciliation…':'Reconciliation unavailable. Gross, adjustments and net are not confirmed.'}</p>
      {state.status==='unavailable'&&onRetry?<Button type="button" size="sm" variant="outline" onClick={onRetry}>Retry reconciliation</Button>:null}
    </Card>
  );
  const report=state.reconciliation,warning=reconciliationWarning(report),groups=reconciliationGroupRows(report,stops);
  return (
    <Card variant="outlined" padding="md" className="space-y-3" role="region" aria-label="Shared spend reconciliation">
      <Typography variant="subtitle" weight="bold">Shared spend reconciliation</Typography>
      <Typography variant="caption" color="textSecondary">{SPEND_RECONCILIATION_BASIS} Base currency: {report.currency}.</Typography>
      <dl className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {reconciliationRows(report).map(row=>(
          <div key={row.label} className="rounded-lg border border-default p-3">
            <dt className="text-xs">{row.label}</dt>
            <dd className="font-semibold tabular-nums break-words">{row.value}</dd>
          </div>
        ))}
      </dl>
      {warning?<p role="status" className="text-sm font-medium">{warning}</p>:null}
      <Typography variant="caption" color="textSecondary">{SPEND_RECONCILIATION_NOTE}</Typography>
      {groups.categories.length||groups.stops.length?(
        <details className="space-y-2">
          <summary className="cursor-pointer text-sm font-semibold">Verified category and stop breakdown</summary>
          {([['Categories',groups.categories],['Stops',groups.stops]] as const).map(([heading,rows])=>rows.length?(
            <div key={heading} className="space-y-2">
              <p className="font-semibold text-sm">{heading}</p>
              <ul className="space-y-1">{rows.map((row,index)=>(
                <li key={index} className="rounded-lg border border-default p-2 text-sm">
                  <p className="font-semibold break-words capitalize">{row.label}</p>
                  <p className="tabular-nums break-words">Gross {row.gross} · Adjustment {row.adjustment} · Net {row.net}</p>
                  <p className="text-xs">{row.count} original expenses</p>
                </li>
              ))}</ul>
            </div>
          ):null)}
        </details>
      ):null}
    </Card>
  );
}
