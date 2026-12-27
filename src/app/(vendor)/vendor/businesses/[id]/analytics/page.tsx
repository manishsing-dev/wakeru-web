'use client';

import React,{use,useState} from 'react';
import {useRouter} from 'next/navigation';
import {useVendorAnalytics,useVendorFinanceSession} from '@/hooks/useLocal';
import type {VendorFinanceScope} from '@/lib/vendorFinanceScope';
import {Card} from '@/design-system/components/Card';
import {PageHeader} from '@/design-system/components/CompactShellPrimitives';
import {Button} from '@/design-system/components/Button';
import {EmptyState,Skeleton} from '@/design-system/components/Feedback';
import {BusinessNavTabs} from '@/features/vendor/BusinessNavTabs';
import {METRICS,exactAnalyticsMoney,analyticsCsvRows,type VerifiedVendorAnalytics} from '@/lib/verifiedVendorAnalytics';
import {serializeVendorAnalyticsCsv} from '@/lib/vendorAnalyticsCsv';
import {getActiveQueryScope} from '@/lib/queryScope';
import {sameClaimScope} from '@/lib/settlementClaimNotifications';

type Timeframe='7d'|'30d'|'90d'|'1y';
const ranges:Record<Timeframe,string>={'7d':'7 Days','30d':'30 Days','90d':'3 Months','1y':'1 Year'};

function downloadReport(data:VerifiedVendorAnalytics){
  const content=serializeVendorAnalyticsCsv(analyticsCsvRows(data));
  const url=URL.createObjectURL(new Blob([content],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');
  a.href=url;a.download='wakeru-vendor-analytics-'+data.period.timeframe+'.csv';
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function ScopedAnalyticsStatus({businessId,timeframe,scope}:{businessId:string;timeframe:Timeframe;scope:VendorFinanceScope}){
  const report=useVendorAnalytics(businessId,timeframe,scope);
  if(report.isLoading||report.isFetching)return <Card className="p-4"><Button disabled variant="outline">Export CSV</Button><Skeleton height={160}/></Card>;
  if(!report.isError&&report.data?.availability==='verified'){
    const data=report.data.report;
    return <div className="space-y-4">
      <Card className="p-4 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Verified reporting period</h2><Button size="sm" variant="outline" onClick={()=>{if(sameClaimScope(scope,getActiveQueryScope()))downloadReport(data);}}>Export CSV</Button></div>
        <p role="status" className="text-xs text-secondary">{ranges[timeframe]} · {data.period.startAt} (inclusive) to {data.period.endAt} (exclusive), UTC.</p>
        <p className="text-xs text-secondary">Counts reflect records in this period; confirmed bookings use recorded confirmation time.</p>
      </Card>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {(Object.keys(METRICS) as Array<keyof typeof METRICS>).map(key=><Card key={key} className="p-4"><p className="text-xs text-secondary">{METRICS[key]}</p><p className="mt-2 text-2xl font-semibold">{data.counts[key].toLocaleString()}</p></Card>)}
      </div>
      <Card className="p-4 space-y-3"><h2 className="font-semibold">Recorded ad spend</h2>
        {data.moneyStatus==='unverified_currency'?<p className="text-secondary text-sm">Unavailable: historical currency needs review.</p>:data.spendGroups.length===0?<p className="text-secondary text-sm">No recorded ad spend in this period.</p>:data.spendGroups.map(group=><div className="flex justify-between border-b border-default py-2" key={group.currency}><span>{group.currency}</span><span className="font-medium">{exactAnalyticsMoney(group)}</span></div>)}
        <p className="text-xs text-secondary">Separate denominations, no inferred conversion. Actual collected revenue is not verified.</p>
      </Card>
    </div>;
  }
  return <Card className="p-6">
    <div className="flex justify-end"><Button disabled variant="outline">Export CSV</Button></div>
    <EmptyState icon="bar-chart" title="Analytics Unavailable" description={
      report.isError?'Could not verify the current vendor report. Please retry.':
        report.data?.availability==='scope_unverified'?'The business response does not verify the current owner and region. No analytics metrics were requested.':
        'The server does not supply a verified reporting period, source completeness, or monetary denomination groups. Verified analytics and CSV export are unavailable.'
    }/>
    <Button variant="outline" onClick={()=>void report.refetch()} disabled={report.isFetching}>Retry analytics</Button>
  </Card>;
}
export default function BusinessAnalyticsPage({params}:{params:Promise<{id:string}>}){
  const {id}=use(params);
  const router=useRouter();
  const [timeframe,setTimeframe]=useState<Timeframe>('30d');
  const session=useVendorFinanceSession();
  return <div className="mx-auto max-w-7xl space-y-4">
    <PageHeader pattern eyebrow="Insights" title="Performance & Analytics" subtitle="Verified reporting availability." backLabel="Businesses" onBack={()=>router.push('/vendor')} actions={
      <div className="flex flex-wrap items-center gap-2">
        {(!session.scope||session.isLoading)&&<Button size="sm" variant="outline" disabled>Export CSV</Button>}
        <div role="group" aria-label="Analytics date range" className="flex items-center gap-1.5 rounded-control border border-default bg-surface-muted p-1">
          {(Object.keys(ranges) as Timeframe[]).map(tf=><button key={tf} type="button" aria-pressed={timeframe===tf} onClick={()=>setTimeframe(tf)} className={`rounded px-3 py-1 text-xs font-semibold transition-all focus-visible:outline-2 focus-visible:outline-offset-2 ${timeframe===tf?'bg-primary text-inverse shadow-xs':'text-secondary hover:text-primary'}`}>{ranges[tf]}</button>)}
        </div>
      </div>
    }/>
    <BusinessNavTabs businessId={id} activeTab="analytics"/>
    <p role="status" className="text-xs text-secondary">Selected rolling timeframe: {timeframe}. Exact UTC dates and CSV become available only after the current report is verified.</p>
    {session.isLoading?<Skeleton height={160}/>:session.scope?<ScopedAnalyticsStatus key={JSON.stringify([session.scope,id,timeframe])} businessId={id} timeframe={timeframe} scope={session.scope}/>:<Card className="p-6"><EmptyState icon="bar-chart" title="Analytics Unavailable" description="Verify the current vendor account and region before requesting a report."/><Button variant="outline" onClick={()=>void session.refetch()} disabled={session.isFetching}>Retry analytics</Button></Card>}
  </div>;
}
