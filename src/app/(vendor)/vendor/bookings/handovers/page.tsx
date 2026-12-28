'use client';

import {useEffect,useMemo,useState} from 'react';
import {useRouter} from 'next/navigation';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {useVendorFinanceSession} from '@/hooks/useLocal';
import {loadHandoverProperties,loadHandoverStays} from '@/api/vendorDailyHandover';
import type {VendorFinanceScope} from '@/lib/vendorFinanceScope';
import {type HandoverProperty,type HandoverStay} from '@/lib/vendorDailyHandover';
import {civilDateAt,civilDateTimeAt,validCivilDate} from '@/lib/listingCivilTime';
import {PageHeader} from '@/design-system/components/CompactShellPrimitives';
import {Card,CardContent} from '@/design-system/components/Card';
import {Button} from '@/design-system/components/Button';
import {Badge} from '@/design-system/components/Badge';
import {RetryErrorState,Skeleton} from '@/design-system/components/Feedback';
import {getActiveQueryScope} from '@/lib/queryScope';

const PROPERTY_COLUMNS=5,STAYS_PER_PAGE=10;
const key=(scope:VendorFinanceScope)=>['vendor','daily-handover',scope] as const;
function current(scope:VendorFinanceScope){const active=getActiveQueryScope();return active.userId===scope.userId&&active.region===scope.region;}

export default function HandoverPage(){
  const session=useVendorFinanceSession();
  if(session.isLoading)return <Skeleton height={240}/>;
  if(!session.scope)return <RetryErrorState title="Vendor handover access unavailable" message="Verify the current vendor account and region." isRetrying={session.isFetching} onRetry={()=>void session.refetch()}/>;
  return <ScopedHandover key={JSON.stringify(session.scope)} scope={session.scope}/>;
}
function ScopedHandover({scope}:{scope:VendorFinanceScope}){
  const router=useRouter(),queryClient=useQueryClient();
  const [selectedDate,setSelectedDate]=useState<string|null>(null),[dateInput,setDateInput]=useState('');
  const [now,setNow]=useState(()=>Date.now());
  useEffect(()=>{const interval=setInterval(()=>setNow(Date.now()),30000);return ()=>clearInterval(interval);},[]);
  const [selected,setSelected]=useState('all'),[propertyPage,setPropertyPage]=useState(1);
  const directory=useQuery({queryKey:[...key(scope),'directory'],queryFn:({signal})=>loadHandoverProperties(scope,signal),
    enabled:current(scope),staleTime:0,retry:false,refetchOnMount:'always'});
  const properties=useMemo(()=>directory.isSuccess&&!directory.isFetching&&!directory.isError&&current(scope)?directory.data:undefined,[directory.data,directory.isSuccess,directory.isFetching,directory.isError,scope]);
  const shown=properties?.filter(property=>selected==='all'||property.id===selected);
  const pages=Math.max(1,Math.ceil((shown?.length??0)/PROPERTY_COLUMNS));
  const page=Math.min(propertyPage,pages);
  return <div className="space-y-4">
    <PageHeader eyebrow="Reservations" title="Daily handover" pattern
      subtitle="Read-only arrivals and departures for stays across properties in your current vendor account and region."
      backLabel="Booking inbox" onBack={()=>router.push('/vendor/bookings')}
      actions={<Button size="sm" variant="outline" onClick={()=>void queryClient.invalidateQueries({queryKey:key(scope)})}>Refresh handover</Button>}/>
    <p className="rounded-xl border border-default p-3 text-xs text-secondary">
      Each property uses its verified listing time zone. Today can be a different calendar date for each property.
      Reservation dates and statuses are not evidence of a guest’s physical arrival or departure.
    </p>
    <Card><CardContent className="flex flex-wrap items-end gap-3">
      <form className="flex flex-wrap items-end gap-2" onSubmit={e=>{e.preventDefault();if(validCivilDate(dateInput)){setSelectedDate(dateInput);setPropertyPage(1);}}}>
        <label className="flex flex-col gap-1 text-xs text-secondary">Specific listing-local date
          <input className="min-h-10 rounded-md border border-default bg-surface px-2 text-sm text-primary" type="date" value={dateInput}
            onChange={e=>setDateInput(e.target.value)}/>
        </label>
        <Button type="submit" size="sm" disabled={!validCivilDate(dateInput)}>Apply date</Button>
      </form>
      <Button variant="outline" size="sm" onClick={()=>{setSelectedDate(null);setPropertyPage(1);setNow(Date.now());}}>Today at each property</Button>
      <label className="flex flex-col gap-1 text-xs text-secondary">Filter property
        <select className="min-h-10 max-w-xs rounded-md border border-default bg-surface px-2 text-sm text-primary" value={selected}
          disabled={!properties} onChange={e=>{setSelected(e.target.value);setPropertyPage(1);}}>
          <option value="all">All verified properties</option>
          {properties?.map(property=><option key={property.id} value={property.id}>{property.businessName}</option>)}
          {selected!=='all'&&!properties?.some(property=>property.id===selected)?<option value={selected}>Selected property unavailable</option>:null}
        </select>
      </label>
      <span className="text-xs text-secondary">{selectedDate?`Selected date: ${selectedDate} at each property`:"Today at each property"}</span>
      {dateInput&&!validCivilDate(dateInput)?<span role="alert" className="text-xs text-error">Enter a valid calendar date.</span>:null}
    </CardContent></Card>
    {directory.isFetching||directory.isPending?<Skeleton height={160}/>:directory.isError||!properties?
      <RetryErrorState title="Property directory unavailable" message="Cannot verify the current property list. Retry before reviewing handovers." onRetry={()=>void directory.refetch()}/>:
      shown?.length===0?<Card><CardContent className="p-5 text-sm text-secondary">{selected==='all'?'No verified properties for this vendor account.':'The selected property is unavailable in the current directory.'}</CardContent></Card>:
      <>
        <p className="text-xs text-secondary">Showing {(page-1)*PROPERTY_COLUMNS+1}–{Math.min(page*PROPERTY_COLUMNS,shown!.length)} of {shown!.length} verified properties. Property failures are not counted as zero stays.</p>
        <div className="space-y-4">
          {shown!.slice((page-1)*PROPERTY_COLUMNS,page*PROPERTY_COLUMNS).map(property=>{
            const dateLocal=property.timeZone?(selectedDate??civilDateAt(now,property.timeZone)):null;
            return <PropertyHandover key={JSON.stringify([property.id,dateLocal,property.timeZone])} property={property} dateLocal={dateLocal} scope={scope}/>;
          })}
        </div>
        {pages>1?<div className="flex items-center justify-between gap-2">
          <Button variant="outline" size="sm" disabled={page<=1} onClick={()=>setPropertyPage(page-1)}>Previous properties</Button>
          <span className="text-xs text-secondary">Property page {page} of {pages}</span>
          <Button variant="outline" size="sm" disabled={page>=pages} onClick={()=>setPropertyPage(page+1)}>Next properties</Button>
        </div>:null}
      </>}
  </div>;
}
function PropertyHandover({scope,property,dateLocal}:{scope:VendorFinanceScope;property:HandoverProperty;dateLocal:string|null}){
  if(!property.timeZone||!dateLocal)return <Card><CardContent className="space-y-3"><h2 className="text-base font-semibold text-primary">{property.businessName}</h2><p className="text-sm text-secondary">Local handover unavailable. Set a verified listing time zone before reviewing dates.</p></CardContent></Card>;
  return <LocalPropertyHandover scope={scope} property={property} dateLocal={dateLocal} zone={property.timeZone}/>;
}
function LocalPropertyHandover({scope,property,dateLocal,zone}:{scope:VendorFinanceScope;property:HandoverProperty;dateLocal:string;zone:string}){
  const router=useRouter();
  const [currentPage,setCurrentPage]=useState(1);
  const result=useQuery({queryKey:[...key(scope),'property',property.id,dateLocal,zone],queryFn:({signal})=>loadHandoverStays(scope,property.id,dateLocal,signal,zone),
    enabled:current(scope),staleTime:0,retry:false,refetchOnMount:'always'});
  const data=result.isSuccess&&!result.isFetching&&!result.isError&&current(scope)?result.data:undefined;
  const pages=Math.max(1,Math.ceil((data?.items.length??0)/STAYS_PER_PAGE)),page=Math.min(currentPage,pages);
  return <Card><CardContent className="space-y-3">
    <section aria-label={property.businessName}>
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
        <h2 className="text-base font-semibold text-primary">{property.businessName} <span className="text-xs font-normal text-secondary">{dateLocal} · {zone}</span></h2>
        <Button variant="outline" size="sm" onClick={()=>{setCurrentPage(1);void result.refetch();}}>Refresh {property.businessName}</Button>
      </div>
      {result.isFetching||result.isPending?<Skeleton height={100}/>:result.isError||!data?
        <RetryErrorState title="Property handover unavailable" message="Could not verify this property’s stays. Retry it independently." onRetry={()=>void result.refetch()}/>:
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Badge variant="secondary">{data.items.filter(item=>item.arrives).length} arrivals</Badge>
            <Badge variant="secondary">{data.items.filter(item=>item.departs).length} departures</Badge>
            <Badge variant="neutral">{data.items.length} stays</Badge>
            <span className="text-xs text-secondary">Read completed: {data.readCompletedAtUtc.replace('T',' ').slice(0,19)} UTC.</span>
          </div>
          {data.items.length===0?<p className="py-3 text-sm text-secondary">No eligible stays arriving or departing on this listing-local date.</p>:
            <>
              <ul className="divide-y divide-[var(--token-semantic-colors-border-subtle)]">
                {data.items.slice((page-1)*STAYS_PER_PAGE,page*STAYS_PER_PAGE).map(stay=>
                  <HandoverRow key={stay.id} stay={stay} zone={zone} onReview={()=>router.push('/vendor/businesses/'+encodeURIComponent(property.id)+'/reservations?'+new URLSearchParams({reservationId:stay.id}).toString())}/>)}
              </ul>
              {pages>1?<div className="flex justify-between items-center gap-2">
                <Button variant="outline" size="sm" disabled={page<=1} onClick={()=>setCurrentPage(page-1)}>Previous stays</Button>
                <span className="text-xs text-secondary">Stay page {page} of {pages}</span>
                <Button variant="outline" size="sm" disabled={page>=pages} onClick={()=>setCurrentPage(page+1)}>Next stays</Button>
              </div>:null}
            </>}
        </div>}
    </section>
  </CardContent></Card>;
}

function HandoverRow({stay,zone,onReview}:{stay:HandoverStay;zone:string;onReview:()=>void}){
  return <li className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
    <div className="min-w-0 space-y-1">
      <p className="font-semibold text-sm text-primary">{stay.serviceName}</p>
      <p className="text-xs text-secondary break-all">Reservation {stay.bookingReference}</p>
      <div className="flex flex-wrap items-center gap-1">
        {stay.arrives&&stay.startAt?<Badge variant="info">Arrival {civilDateTimeAt(Date.parse(stay.startAt),zone)?.slice(11,16)??"Time unavailable"} {zone}</Badge>:null}
        {stay.departs&&stay.endAt?<Badge variant="warning">Departure {civilDateTimeAt(Date.parse(stay.endAt),zone)?.slice(11,16)??"Time unavailable"} {zone}</Badge>:null}
        <Badge variant="neutral">Reservation: {stay.status}</Badge>
      </div>
    </div>
    <Button variant="outline" size="sm" onClick={onReview}>Review reservation</Button>
  </li>;
}
