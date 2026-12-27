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

type Timeframe='7d'|'30d'|'90d'|'1y';
const ranges:Record<Timeframe,string>={'7d':'7 Days','30d':'30 Days','90d':'3 Months','1y':'1 Year'};

function ScopedAnalyticsStatus({businessId,timeframe,scope}:{businessId:string;timeframe:Timeframe;scope:VendorFinanceScope}){
  const report=useVendorAnalytics(businessId,timeframe,scope);
  if(report.isLoading||report.isFetching)return <Skeleton height={160}/>;
  return <Card className="p-6">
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
        <Button size="sm" variant="outline" disabled>Export CSV</Button>
        <div role="group" aria-label="Analytics date range" className="flex items-center gap-1.5 rounded-control border border-default bg-surface-muted p-1">
          {(Object.keys(ranges) as Timeframe[]).map(tf=><button key={tf} type="button" aria-pressed={timeframe===tf} onClick={()=>setTimeframe(tf)} className={`rounded px-3 py-1 text-xs font-semibold transition-all focus-visible:outline-2 focus-visible:outline-offset-2 ${timeframe===tf?'bg-primary text-inverse shadow-xs':'text-secondary hover:text-primary'}`}>{ranges[tf]}</button>)}
        </div>
      </div>
    }/>
    <BusinessNavTabs businessId={id} activeTab="analytics"/>
    <p role="status" className="text-xs text-secondary">Selected rolling timeframe: {timeframe}. Exact query timestamps are not supplied by the server; source completeness and currency groups are unverified. CSV export is disabled.</p>
    {session.isLoading?<Skeleton height={160}/>:session.scope?<ScopedAnalyticsStatus key={JSON.stringify([session.scope,id,timeframe])} businessId={id} timeframe={timeframe} scope={session.scope}/>:<Card className="p-6"><EmptyState icon="bar-chart" title="Analytics Unavailable" description="Verify the current vendor account and region before requesting a report."/><Button variant="outline" onClick={()=>void session.refetch()} disabled={session.isFetching}>Retry analytics</Button></Card>}
  </div>;
}
