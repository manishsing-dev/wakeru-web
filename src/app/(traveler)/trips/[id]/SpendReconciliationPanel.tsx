'use client';

import { useState, type ReactNode } from 'react';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Card } from '@/design-system/components/Card';
import { Button } from '@/design-system/components/Button';
import { Modal } from '@/design-system/components/Modal';
import { Typography } from '@/design-system/components/Typography';
import {
  reconciliationRows, reconciliationWarning, reconciliationGroupRows, SPEND_RECONCILIATION_BASIS, SPEND_RECONCILIATION_NOTE,
  type SpendReconciliation, type SpendReconciliationState,
} from '@/lib/spendReconciliation';

type Stops = Array<{_id?:string;id?:string;name?:string}>;

function ReconciliationDetails({report,stops}: {report:SpendReconciliation;stops?:Stops}) {
  const warning=reconciliationWarning(report),groups=reconciliationGroupRows(report,stops);
  return (
    <div className="space-y-3">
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
    </div>
  );
}

export function SpendReconciliationPanel({state,stops,onRetry,compact=false,toolbar}: {
  state:SpendReconciliationState;
  stops?:Stops;
  onRetry?:()=>void;
  compact?:boolean;
  toolbar?:ReactNode;
}) {
  const [open,setOpen]=useState(false);
  const report=state.status==='ready'?state.reconciliation:undefined;
  const unavailable=state.status==='loading'?'Loading verified reconciliation…':'Reconciliation unavailable. Gross, adjustments and net are not confirmed.';
  const retry=state.status==='unavailable'&&onRetry?<Button type="button" size="sm" variant="outline" onClick={onRetry}>Retry reconciliation</Button>:null;
  if(compact){
    const net=report?reconciliationRows(report)[2]:null;
    const warning=report?reconciliationWarning(report):null;
    return (
      <Card variant="solid" padding="sm" className="space-y-2" role="region" aria-label="Shared spend reconciliation" data-testid="trip-compact-spend">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl" style={{backgroundColor:'var(--token-semantic-colors-interaction-primary-soft)',color:'var(--token-semantic-colors-interaction-primary-default)'}} aria-hidden="true"><AppIcon name="pie-chart" size={17}/></span>
            <div className="min-w-0">
              <Typography variant="caption" color="textSecondary">{report?'Net approved spend':'Shared spend reconciliation'}</Typography>
              {net?<p className="font-semibold tabular-nums break-words" style={{color:'var(--token-semantic-colors-text-primary)'}}>{net.value} <span className="text-xs font-normal" style={{color:'var(--token-semantic-colors-text-secondary)'}}>· {report?.currency}</span></p>:
                <p role="status" className="text-xs" style={{color:'var(--token-semantic-colors-text-secondary)'}}>{unavailable}</p>}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {retry}
            {report?<Button type="button" size="sm" variant="outline" aria-haspopup="dialog" onClick={()=>setOpen(true)} leftIcon={<AppIcon name="info" size={14}/>}>Spend details</Button>:null}
            {toolbar}
          </div>
        </div>
        {warning?<p role="status" className="text-xs font-medium" style={{color:'var(--token-semantic-colors-text-secondary)'}}>{warning}</p>:null}
        <Modal isOpen={open} onClose={()=>setOpen(false)} title="Shared spend reconciliation" size="xl" variant="drawer">
          {open?(report?<ReconciliationDetails report={report} stops={stops}/>:<div className="space-y-2"><p role="status">{unavailable}</p>{retry}</div>):null}
        </Modal>
      </Card>
    );
  }
  if(!report)return (
    <Card variant="outlined" padding="md" className="space-y-2" role="region" aria-label="Shared spend reconciliation">
      <Typography variant="subtitle" weight="bold">Shared spend reconciliation</Typography>
      <p role="status" className="text-sm">{unavailable}</p>
      {retry}
    </Card>
  );
  return (
    <Card variant="outlined" padding="md" className="space-y-3" role="region" aria-label="Shared spend reconciliation">
      <Typography variant="subtitle" weight="bold">Shared spend reconciliation</Typography>
      <ReconciliationDetails report={report} stops={stops}/>
    </Card>
  );
}
