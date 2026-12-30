'use client';

import React,{use,useLayoutEffect,useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import {APIError} from '@/api/client';
import {localVendorApi} from '@/api/vendor';
import {useVendorBusinessDetail,useVendorFinanceSession,useVendorReservationDetail,useVendorReservationPage} from '@/hooks/useLocal';
import {getActiveQueryScope} from '@/lib/queryScope';
import type {VendorFinanceScope} from '@/lib/vendorFinanceScope';
import {safeVendorReservation,sameReservationReview,isEligibleVendorCompletion,verifiedVendorCompletion,confirmsVendorCompletion,type SafeVendorReservation,VENDOR_RESERVATION_STATUSES,type VendorReservationFilter,type VendorReservationStatus,validReservationUtcRange,localReservationRange} from '@/lib/vendorReservationProof';
import {Card,CardContent} from '@/design-system/components/Card';
import {PageHeader} from '@/design-system/components/CompactShellPrimitives';
import {Table,TableHeader,TableRow,TableHead,TableBody,TableCell} from '@/design-system/components/Table';
import {Button} from '@/design-system/components/Button';
import {FilterBar} from '@/design-system/components/FilterBar';
import {Select} from '@/design-system/components/Select';
import {Badge,type BadgeVariant} from '@/design-system/components/Badge';
import {BusinessDetailDrawer} from '@/features/vendor/BusinessDetailDrawer';
import {BusinessNavTabs} from '@/features/vendor/BusinessNavTabs';
import {RetryErrorState,Skeleton} from '@/design-system/components/Feedback';
import {formatMinorCurrency} from '@/lib/formatters';
import {verifiedListingZone} from '@/lib/listingTimeZone';
import {civilDateAt} from '@/lib/listingCivilTime';
import {showToast} from '@/stores/toast.store';

const RESERVATIONS_PAGE_SIZE=20;
function getReservationBadgeVariant(status:string):BadgeVariant{
  if(status==='confirmed'||status==='accepted')return 'success';
  if(status==='completed')return 'default';
  if(['cancelled','canceled','rejected'].includes(status))return 'danger';
  return 'warning';
}
function displayAmount(value:SafeVendorReservation):string{
  return value.amountMinor!==null&&value.currency?formatMinorCurrency(value.amountMinor,value.currency):'Amount unavailable';
}
function displayDate(value:string|null,zone:string|null):string{return value?(civilDateAt(Date.parse(value),zone??'UTC')??'Date unavailable'):'Date unavailable';}

export default function VendorReservationsPage({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{reservationId?:string|string[]}>}){
  const {id}=use(params);
  const requested=use(searchParams).reservationId;
  const initialReservationId=typeof requested==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(requested)?requested:null;
  const session=useVendorFinanceSession();
  if(session.isLoading)return <Skeleton height={240}/>;
  if(!session.scope)return <RetryErrorState title="Vendor reservation access unavailable" message="Verify the current vendor account and region." isRetrying={session.isFetching} onRetry={()=>void session.refetch()}/>;
  return <ListingReservations key={JSON.stringify([session.scope,id,initialReservationId])} businessId={id} scope={session.scope} initialReservationId={initialReservationId}/>;
}
function ListingReservations({businessId,scope,initialReservationId}:{businessId:string;scope:VendorFinanceScope;initialReservationId:string|null}){
  const listing=useVendorBusinessDetail(businessId);
  if(listing.isLoading)return <Skeleton height={240}/>;
  const zone=verifiedListingZone(listing.data,{id:businessId,vendorId:scope.vendorId,regionCode:scope.region});
  return <ScopedVendorReservationsPage key={zone??'unverified'} businessId={businessId} scope={scope} initialReservationId={initialReservationId} zone={zone}/>;
}
function ScopedVendorReservationsPage({businessId,scope,initialReservationId,zone}:{businessId:string;scope:VendorFinanceScope;initialReservationId:string|null;zone:string|null}){
  const router=useRouter();
  const mounted=useRef(false),actionLock=useRef(false);
  useLayoutEffect(()=>{mounted.current=true;return ()=>{mounted.current=false;};},[]);
  const scopeCurrent=()=>{const active=getActiveQueryScope();return mounted.current&&active.userId===scope.userId&&active.region===scope.region;};
  const [page,setPage]=useState(1);
  const [filter,setFilter]=useState<VendorReservationFilter>({});
  const [arrivalFrom,setArrivalFrom]=useState('');
  const [arrivalThrough,setArrivalThrough]=useState('');
  const [filterError,setFilterError]=useState<string|null>(null);
  const [selectedReservationId,setSelectedReservationId]=useState<string|null>(initialReservationId);
  const [completingId,setCompletingId]=useState<string|null>(null);
  const [uncertain,setUncertain]=useState<string[]>([]);
  const [actionError,setActionError]=useState<string|null>(null);
  const list=useVendorReservationPage(businessId,page,RESERVATIONS_PAGE_SIZE,scope,filter);
  const applyFilter=(value:VendorReservationFilter)=>{
    if(actionLock.current)return;
    setFilter(value);setPage(1);setSelectedReservationId(null);setActionError(null);setFilterError(null);
  };
  const applyArrival=()=>{
    if(!arrivalFrom&&!arrivalThrough){applyFilter(filter.status?{status:filter.status}:{});return;}
    if(zone){
      const range:VendorReservationFilter={status:filter.status,arrivalFromLocal:arrivalFrom,arrivalThroughLocal:arrivalThrough||undefined,arrivalTimeZone:zone};
      if(!localReservationRange(range)){setFilterError('Enter an available listing-local start date and optional end date on or after it.');return;}
      applyFilter(range);return;
    }
    if(!validReservationUtcRange(arrivalFrom,arrivalThrough)){setFilterError('Enter a valid UTC arrival range with the start on or before the end.');return;}
    applyFilter({...filter,arrivalFromUtc:arrivalFrom,arrivalThroughUtc:arrivalThrough});
  };
  const quickArrival=(todayOnly:boolean)=>{
    if(!zone)return;const day=civilDateAt(Date.now(),zone);if(!day)return;
    setArrivalFrom(day);setArrivalThrough(todayOnly?day:'');
    applyFilter({status:filter.status,arrivalFromLocal:day,arrivalThroughLocal:todayOnly?day:undefined,arrivalTimeZone:zone});
  };
  const filtered=Boolean(filter.status||filter.arrivalFromUtc||filter.arrivalFromLocal);
  const activeFilterCount=Number(Boolean(filter.status))+Number(Boolean(filter.arrivalFromUtc||filter.arrivalFromLocal));
  const resetFilters=()=>{
    if(actionLock.current)return;
    setArrivalFrom('');setArrivalThrough('');applyFilter({});
  };
  const detail=useVendorReservationDetail(businessId,selectedReservationId,scope);
  const reservations=list.data?.items??[];
  const pagination=list.data?.pagination;
  const activeDrawerReservation=!list.isError&&!list.isFetching&&!detail.isError&&!detail.isFetching?detail.data??null:null;
  const readCurrent=async(id:string)=>{
    if(!scopeCurrent())return null;
    const res=await localVendorApi.getReservationDetail(id,{signal:new AbortController().signal,regionCode:scope.region});
    if(!scopeCurrent())return null;
    return res.success===true?safeVendorReservation(res.data,businessId,scope.region,id):null;
  };
  const refresh=()=>{void list.refetch();if(selectedReservationId)void detail.refetch();};
  const handleComplete=async(review:SafeVendorReservation)=>{
    if(!scopeCurrent()||actionLock.current||list.isFetching||list.isError||uncertain.includes(review.id)||!isEligibleVendorCompletion(review))return;
    actionLock.current=true;setCompletingId(review.id);setActionError(null);
    let submitted=false;
    const needsReview=()=>{
      setUncertain(current=>current.includes(review.id)?current:[...current,review.id]);
      setActionError('Reservation completion requires review. Refresh the current record; do not submit another completion until reviewed.');
      showToast.warning('Completion requires review','The current reservation completion could not be verified.');
    };
    try{
      const fresh=await readCurrent(review.id);
      if(!scopeCurrent())return;
      if(!sameReservationReview(review,fresh)||!isEligibleVendorCompletion(fresh)){
        showToast.warning('Review current reservation','The current reservation changed or is unavailable. No completion submitted.');
        refresh();return;
      }
      submitted=true;
      const res=await localVendorApi.completeReservation(review.id,{regionCode:scope.region});
      if(!scopeCurrent())return;
      const ack=verifiedVendorCompletion(res,review),readback=await readCurrent(review.id);
      if(!scopeCurrent())return;
      const listRead=await list.refetch();
      if(!scopeCurrent())return;
      if(selectedReservationId===review.id)void detail.refetch();
      if(!ack||!confirmsVendorCompletion(readback,review)||listRead.isError){needsReview();return;}
      showToast.success('Reservation completed','The current reservation was confirmed complete.');
    }catch(error){
      if(!scopeCurrent())return;
      if(submitted&&error instanceof APIError&&(error.status===400||error.status===422)){
        // A definite validation refusal permits another explicit review only if
        // the server still authoritatively returns the same eligible reservation.
        let current:SafeVendorReservation|null=null;
        try{current=await readCurrent(review.id);}catch{/* unavailable stays locked */}
        if(!scopeCurrent())return;
        if(sameReservationReview(review,current)&&isEligibleVendorCompletion(current)){
          setActionError(error.message);
          showToast.error('Completion rejected',error.message);
          refresh();return;
        }
      }
      if(submitted)needsReview();
      else showToast.warning('Review current reservation','Could not verify the reservation. No completion submitted.');
      refresh();
    }finally{
      actionLock.current=false;
      if(scopeCurrent())setCompletingId(null);
    }
  };
  const rangeStart=!pagination||pagination.total===0?0:(pagination.page-1)*pagination.limit+1;
  const rangeEnd=Math.min(pagination?.total??0,rangeStart+Math.max(0,reservations.length-1));
  return (
    <div className="workspace-page space-y-4">
      <PageHeader pattern eyebrow="Check-In Records" title="Reservations & Check-In" subtitle="Review reservation references and check-in status. Access credentials require verified issuance." backLabel="Businesses" onBack={()=>router.push('/vendor')}/>
      <BusinessNavTabs businessId={businessId} activeTab="reservations"/>
      <Card><CardContent className="p-3">
        <FilterBar
          activeFilterCount={activeFilterCount}
          onResetFilters={completingId?undefined:resetFilters}
        >
          <label className="flex min-w-0 flex-col gap-1 text-xs text-secondary">Reservation status
            <Select aria-label="Reservation status" className="w-full" disabled={Boolean(completingId)} value={filter.status??''} onChange={event=>{
              const status=event.target.value as VendorReservationStatus|'';
              if(status&&!VENDOR_RESERVATION_STATUSES.includes(status))return;
              applyFilter({...filter,status:status||undefined});
            }}>
              <option value="">All statuses</option><option value="confirmed">Confirmed</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option><option value="no_show">No show</option>
            </Select>
          </label>
          <div className="flex flex-col gap-3">
            <label className="flex min-w-0 flex-col gap-1 text-xs text-secondary">Arrival from ({zone??'UTC'})
              <input aria-label={`Arrival from (${zone??'UTC'})`} type="date" className="min-h-11 w-full min-w-0 rounded-md border border-border bg-surface px-3 py-2 text-sm text-primary" value={arrivalFrom} disabled={Boolean(completingId)} onChange={event=>setArrivalFrom(event.target.value)}/>
            </label>
            <label className="flex min-w-0 flex-col gap-1 text-xs text-secondary">Arrival through ({zone??'UTC'})
              <input aria-label={`Arrival through (${zone??'UTC'})`} type="date" className="min-h-11 w-full min-w-0 rounded-md border border-border bg-surface px-3 py-2 text-sm text-primary" value={arrivalThrough} disabled={Boolean(completingId)} onChange={event=>setArrivalThrough(event.target.value)}/>
            </label>
            <p className="text-xs text-secondary">{zone?`Arrival dates use ${zone}; leave the end blank for all later arrivals.`:'Listing-local calendar unavailable. Explicit UTC dates are still available.'}</p>
            {filterError?<p role="alert" className="text-xs text-error">{filterError}</p>:null}
            <div className="flex flex-wrap gap-2">
              {zone?<><Button size="sm" variant="outline" disabled={Boolean(completingId)} onClick={()=>quickArrival(true)}>Today</Button><Button size="sm" variant="outline" disabled={Boolean(completingId)} onClick={()=>quickArrival(false)}>Upcoming</Button></>:null}
              <Button size="sm" disabled={Boolean(completingId)} onClick={applyArrival}>Apply arrival range</Button>
            </div>
            <p className="text-xs text-secondary">Select Apply arrival range to use these dates. Done closes the filter panel.</p>
          </div>
        </FilterBar>
        {filterError?<p className="mt-2 text-xs text-error">Arrival range not applied. Reopen filters to review the dates.</p>:null}
      </CardContent></Card>
      {actionError?<p role="alert" className="rounded-lg border border-feedback-error bg-feedback-error px-3 py-2 text-xs text-error">{actionError}</p>:null}
      {list.isLoading||list.isFetching?<Card className="animate-pulse h-48 bg-surface-muted"/>:list.isError||!list.data?(
        <RetryErrorState title="Could not load reservations" message="Current reservation records are unavailable." onRetry={()=>void list.refetch()}/>
      ):reservations.length===0?(
        <Card><CardContent className="text-center py-20 space-y-3"><h3 className="text-lg font-bold text-primary">{filtered?"No matching reservations":"No reservations on this page"}</h3><p className="text-xs text-secondary max-w-sm mx-auto">{filtered?"Clear filters to see other reservation records.":"Confirmed reservation records appear after booking requests are accepted."}</p></CardContent></Card>
      ):(
        <div className="space-y-2">
          <Card className="overflow-hidden">
            <Table>
              <TableHeader><TableRow><TableHead>Reference &amp; Service</TableHead><TableHead>Arrival ({zone??'UTC'}) &amp; Amount</TableHead><TableHead>Access credentials</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
              <TableBody>{reservations.map(res=>(
                <TableRow key={res.id}>
                  <TableCell><div className="font-mono font-bold text-xs text-primary">{res.bookingReference? `Reservation ref: ${res.bookingReference}`:'Reference unavailable'}</div><div className="text-xs text-secondary mt-0.5">{res.serviceName||'Service unavailable'}</div></TableCell>
                  <TableCell className="text-xs"><div>{displayDate(res.startAt,zone)}</div><div className="font-bold text-primary mt-0.5 tabular-nums">{displayAmount(res)}</div></TableCell>
                  <TableCell className="text-xs"><span className="text-muted">Access credentials unavailable. Use verified host check-in details.</span></TableCell>
                  <TableCell><Badge variant={getReservationBadgeVariant(res.status)} className="text-xs">{res.status}</Badge></TableCell>
                  <TableCell className="text-right"><div className="inline-flex items-center gap-2"><Button size="sm" variant="outline" onClick={()=>{setActionError(null);setSelectedReservationId(res.id);}} className="text-xs">Details</Button>{isEligibleVendorCompletion(res)?<Button size="sm" variant="primary" isLoading={completingId===res.id} disabled={Boolean(completingId)||uncertain.includes(res.id)||list.isFetching||list.isError} onClick={()=>void handleComplete(res)} className="text-xs">{uncertain.includes(res.id)?'Completion needs review':'Check-In Complete'}</Button>:null}</div></TableCell>
                </TableRow>
              ))}</TableBody>
            </Table>
          </Card>
          {pagination?<div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <p className="text-xs text-tertiary tabular-nums">Showing {rangeStart}–{rangeEnd} of {pagination.total} reservations</p>
            {pagination.totalPages>1?<div className="flex items-center gap-2">
              <Button size="sm" variant="outline" disabled={list.isFetching||pagination.page<=1} onClick={()=>{setSelectedReservationId(null);setPage(prev=>Math.max(1,prev-1));}}>Previous</Button>
              <span className="text-xs text-secondary tabular-nums">Page {pagination.page} of {pagination.totalPages}</span>
              <Button size="sm" variant="outline" disabled={list.isFetching||pagination.page>=pagination.totalPages} onClick={()=>{setSelectedReservationId(null);setPage(prev=>Math.min(pagination.totalPages,prev+1));}}>Next</Button>
            </div>:null}
          </div>:null}
        </div>
      )}
      {selectedReservationId?(
        <BusinessDetailDrawer eyebrow="Reservation record" title={activeDrawerReservation?.serviceName||'Reservation details'} subtitle={activeDrawerReservation?.bookingReference?`Reference ${activeDrawerReservation.bookingReference}`:'Reference unavailable'} onClose={()=>{setActionError(null);setSelectedReservationId(null);}} headerActions={activeDrawerReservation?<Badge variant={getReservationBadgeVariant(activeDrawerReservation.status)}>{activeDrawerReservation.status}</Badge>:undefined}
          footer={<><Button variant="outline" size="sm" onClick={()=>{setActionError(null);setSelectedReservationId(null);}}>Close</Button>{activeDrawerReservation&&isEligibleVendorCompletion(activeDrawerReservation)?<Button size="sm" variant="primary" isLoading={completingId===activeDrawerReservation.id} disabled={Boolean(completingId)||uncertain.includes(activeDrawerReservation.id)||list.isFetching||list.isError} onClick={()=>void handleComplete(activeDrawerReservation)}>{uncertain.includes(activeDrawerReservation.id)?'Completion needs review':'Check-In Complete'}</Button>:null}</>}>
          <div className="space-y-3">
            {actionError?<p role="alert" className="rounded-lg border border-feedback-error bg-feedback-error px-3 py-2 text-xs text-error">{actionError}</p>:null}
            {detail.isLoading||detail.isFetching?<p className="text-sm text-secondary">Checking current reservation details...</p>:detail.isError||list.isError||!activeDrawerReservation?(
              <RetryErrorState title="Reservation details unavailable" message="Could not verify current reservation access." onRetry={()=>void detail.refetch()}/>
            ):(
              <dl className="space-y-3 text-sm">
                <div className="flex justify-between gap-2"><dt className="text-secondary">Reservation reference</dt><dd className="font-mono font-semibold text-primary">{activeDrawerReservation.bookingReference||'Unavailable'}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-secondary">Amount</dt><dd className="font-bold text-primary tabular-nums">{displayAmount(activeDrawerReservation)}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-secondary">Access credentials</dt><dd>Unavailable pending verified issuance</dd></div>
                <p className="text-xs text-secondary">A reservation reference is informational, not an access pass or payment receipt.</p>
              </dl>
            )}
          </div>
        </BusinessDetailDrawer>
      ):null}
    </div>
  );
}
