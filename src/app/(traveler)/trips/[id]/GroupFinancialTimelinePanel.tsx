'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import apiClient from '@/api/client';
import { useAuth } from '@/features/auth/AuthContext';
import { useRegionStore } from '@/stores/region.store';
import { getActiveQueryScope, type QueryScope } from '@/lib/queryScope';
import { sameClaimScope } from '@/lib/settlementClaimNotifications';
import { verifiedFinancialTimeline } from '@/lib/groupFinancialTimeline';
import { bookingQuoteExponent } from '@/lib/bookingCheckoutReview';
import { formatReconciliationMinor } from '@/lib/spendReconciliation';
import { Modal } from '@/design-system/components/Modal';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Button } from '@/design-system/components/Button';
const names:Record<string,string>={expense_created:'Expense recorded',expense_edited:'Expense edited',claim_recorded:'Payment claim recorded',claim_retried:'Claim retried',partial_payment_confirmed:'Partial payment confirmed',payment_confirmed:'Payment confirmed',claim_withdrawn:'Claim withdrawn'};
const amount=(m:{amountMinor:string;currency:string}|null|undefined)=>{if(!m)return'Amount unavailable';const e=bookingQuoteExponent(m.currency);return e===null?`${m.amountMinor} ${m.currency} minor units`:formatReconciliationMinor(m.amountMinor,m.currency,e);};
export function GroupFinancialTimelinePanel({tripId,compact=false}:{tripId:string;compact?:boolean}){
  const {isAuthenticated,isInitialized,user}=useAuth(),scope=getActiveQueryScope();
  const region=useRegionStore(state=>state.regionCode);
  if(!isAuthenticated||!isInitialized||scope.userId==='anon'||user?._id!==scope.userId||region!==scope.region)return null;
  return <ScopedTimeline key={`${scope.userId}:${scope.region}:${tripId}`} tripId={tripId} scope={scope} compact={compact}/>;
}
function ScopedTimeline({tripId,scope,compact}:{tripId:string;scope:QueryScope;compact:boolean}){
  const [opened,setOpened]=useState(false),[history,setHistory]=useState<Array<string|null>>([null]);
  const current=history[history.length-1],active=opened&&sameClaimScope(scope,getActiveQueryScope());
  const query=useQuery({queryKey:['trip-financial-timeline',scope.userId,scope.region,tripId,current],enabled:active,retry:false,staleTime:0,refetchOnMount:'always',refetchOnWindowFocus:true,
    queryFn:async({signal})=>{
      if(!sameClaimScope(scope,getActiveQueryScope()))throw Error('Account changed');
      const response=await apiClient.get<unknown>(`/trips/${encodeURIComponent(tripId)}/financial-timeline`,{params:{limit:30,cursor:current??undefined},signal,cache:'no-store',skipRetry:true,skipAuthRefresh:true});
      if(signal.aborted||!sameClaimScope(scope,getActiveQueryScope()))throw Error('Account changed');
      const proof=verifiedFinancialTimeline(response,tripId,current);if(!proof)throw Error('Timeline not verified');return proof;
    }});
  const page=active&&!query.isError&&!query.isFetching?query.data:undefined;
  const close=()=>{setOpened(false);setHistory([null]);};
  return <div role="region" aria-label="Shared financial activity" className="min-w-0">
    <Button size="sm" variant="outline" aria-haspopup="dialog" onClick={()=>{setOpened(true);setHistory([null]);}} leftIcon={<AppIcon name="clock" size={14}/>} >View history</Button>
    <Modal isOpen={opened} onClose={close} title="Shared financial activity" size={compact?'lg':'xl'} variant="drawer">
      <div className="space-y-3">
    <p className="text-xs text-secondary">Read-only history of verified current shared expenses and claims. Private, archived and unverified historical records are excluded; this is not a complete ledger or balance.</p>
    {opened&&active?<>{query.isFetching?<p role="status" className="text-sm">Checking shared history…</p>:query.isError||!page?<><p role="status" className="text-sm">Shared history unavailable.</p><Button size="sm" variant="outline" onClick={()=>void query.refetch()}>Retry history</Button></>:<>
      {page.events.length===0?<p className="text-sm">No verified activity on this page.</p>:<ol className="space-y-2">{page.events.map(event=><li key={event.id} className="rounded-lg border border-default p-2 text-sm"><p className="font-semibold">{names[event.type]}</p><p className="text-xs text-secondary">{event.at.replace('T',' ').slice(0,16)} UTC · {event.actorKnown?'Recorded member action':'Actor unavailable'}</p>
        {event.type==='expense_created'?<p>{amount(event.localAmount)} (recorded amount)</p>:event.type==='expense_edited'?<ul className="text-xs space-y-1">{event.changes?.map((c,i)=><li key={`${c.field}:${i}`}>{c.field==='amountLocal'||c.field==='amountBase'?`${c.field==='amountLocal'?'Original amount':'Base amount'}: ${amount(c.before)} → ${amount(c.after)}`:`${c.field} changed`}</li>)}</ul>:<p>{amount(event.amount)}</p>}</li>)}</ol>}
      <div className="flex flex-wrap items-center justify-between gap-2"><Button size="sm" variant="outline" disabled={history.length===1} onClick={()=>setHistory(h=>h.slice(0,-1))}>Previous</Button><span className="text-xs">Page {history.length}</span><Button size="sm" variant="outline" disabled={!page.hasMore||!page.nextCursor} onClick={()=>{if(page.nextCursor)setHistory(h=>[...h,page.nextCursor]);}}>Next</Button></div>
    </>}</>:null}
      </div>
    </Modal>
  </div>;
}
