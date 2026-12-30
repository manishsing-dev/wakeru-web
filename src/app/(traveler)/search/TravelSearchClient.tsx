'use client';
import React,{useCallback} from 'react';
import {useRouter} from 'next/navigation';
import {useAuth} from '@/features/auth/AuthContext';
import {getActiveQueryScope} from '@/lib/queryScope';
import {useRegionStore} from '@/stores/region.store';
import {tripsApi} from '@/api/trips';
import {expensesApi} from '@/api/expenses';
import {receiptsApi} from '@/api/receipts';
import {settlementsApi} from '@/api/settlements';
import {useScopedTravelSearch} from '@/hooks/useScopedTravelSearch';
import type {SearchHit,TravelSearchApi} from '@/lib/scopedTravelSearch';
import {Button} from '@/design-system/components/Button';
import {Card} from '@/design-system/components/Card';
import {Input} from '@/design-system/components/Input';
import {AppIcon} from '@/design-system/components/AppIcon';
import {Typography} from '@/design-system/components/Typography';
import {PageHeroBanner} from '@/design-system/components/PageHeroBanner';
import {WakeruBrandMark} from '@/components/common/WakeruBrandMark';
import {travelSearchPresentation} from '@/lib/travelSearchPresentation';
const api:TravelSearchApi={trips:(term,page)=>tripsApi.getMyTrips({searchName:term,page,limit:20,includeStats:'false'}),trip:id=>tripsApi.getTrip(id),expenses:(id,term,page)=>expensesApi.getTripExpenses(id,{search:term,page,limit:20,view:'summary'}),receipts:(id,page)=>receiptsApi.getTripReceipts(id,{page,limit:20,view:'summary'}),settlement:id=>settlementsApi.getSettlement(id)};
const titles={trips:'Trips',people:'Trip members',expenses:'Expenses',receipts:'My receipts',transfers:'My transfers'};
const kinds={trip:'Trip',person:'Trip member',expense:'Expense',receipt:'Receipt',transfer:'Transfer'};
export function TravelSearchClient(){const{user,isInitialized}=useAuth();const region=useRegionStore(s=>s.regionCode),scope=getActiveQueryScope();if(!isInitialized||!user?._id||scope.userId!==user._id||scope.region!==region)return <p>Sign in to search your trips.</p>;return <SearchScreen key={JSON.stringify([scope.userId,scope.region])} userId={scope.userId} region={scope.region}/>;}
function SearchStateCard({title,description,kind,retry}:{title:string;description:string;kind:'status'|'alert';retry?:()=>void}){
 return <Card variant="medium" padding="xl" pattern="empty" patternDensity="subtle" patternPlacement="center" className="flex min-h-[11rem] items-center justify-center sm:min-h-[13rem]">
  <div className="flex w-full max-w-md flex-col items-center gap-3 text-center">
   <div aria-hidden="true" className="flex h-14 w-14 items-center justify-center rounded-2xl" style={{backgroundColor:'var(--token-component-colors-input-background)',border:'1px solid var(--token-semantic-colors-border-subtle)'}}>
    <WakeruBrandMark size={40}/>
   </div>
   <div role={kind} className="space-y-1">
    <Typography as="h2" variant="title" weight="semibold">{title}</Typography>
    <Typography variant="bodySm" color="textSecondary">{description}</Typography>
   </div>
   {retry&&<Button size="sm" variant="outline" onClick={retry}>Retry</Button>}
  </div>
 </Card>;
}
function SearchScreen({userId,region}:{userId:string;region:string}){
 const router=useRouter(),current=useCallback(()=>{const s=getActiveQueryScope();return s.userId===userId&&s.region===region;},[userId,region]),search=useScopedTravelSearch(api,userId,current);
 const open=(item:SearchHit)=>{if(!current())return;const id=encodeURIComponent(item.id);if(item.kind==='trip')router.push(`/trips/${id}`);else if(search.tripId){const trip=encodeURIComponent(search.tripId);if(item.kind==='person')router.push(`/person/${id}`);else if(item.kind==='expense')router.push(`/expenses/${id}`);else if(item.kind==='receipt')router.push(`/receipts/confirm?receiptId=${id}&tripId=${trip}`);else router.push(`/settlements/${trip}?reviewTransfer=${id}`);}};
 const presentation=travelSearchPresentation(search);
 return <main className="workspace-page space-y-4">
 <PageHeroBanner eyebrow="TRAVEL WORKSPACE" title="Search travel" subtitle="Find your trips, members and travel records without leaving your workspace."/>
 <Card variant="outlined" padding="md" className="space-y-3"><Input helpText="Enter at least two characters. Results are limited to requested pages." label={search.tripId?'Search within selected trip':'Search my trips'} value={search.term} onChangeText={search.changeTerm} placeholder={search.tripId?'Name, merchant, category or status':'Trip name'} maxLength={80} autoComplete="off" leftIcon={<AppIcon name="search" size={18}/>}/>{search.tripId&&<div className="flex flex-wrap gap-2 items-center"><Typography variant="caption">{search.result?.tripTitle||'Selected trip'}</Typography><Button size="sm" variant="outline" onClick={()=>search.selectTrip(undefined)}>Search other trips</Button></div>}{search.focus&&<Button size="sm" variant="outline" onClick={search.showAll}>Back to all result types</Button>}</Card>
 {presentation==='initial'?<SearchStateCard title="Where did you go?" description="Enter a trip name to get started. Choose a trip to search its members, expenses, your receipts and transfers." kind="status"/>:
 presentation==='short'?<SearchStateCard title="Keep typing" description="Enter at least two characters to search." kind="status"/>:
 presentation==='loading'?<SearchStateCard title="Searching your workspace…" description="Checking current search scope." kind="status"/>:
 presentation==='denied'?<SearchStateCard title="Trip membership could not be verified" description="Retry to check your access before showing any trip results." kind="alert" retry={search.retry}/>:
 presentation==='error'?<SearchStateCard title="Search unavailable" description="We couldn't verify the result. Please try again." kind="alert" retry={search.retry}/>:<>
 {presentation==='empty'&&<SearchStateCard title="No matches on this page" description="Try another search term or use the available page controls below." kind="status"/>}
 {search.result?.groups.map(group=><Card key={group.kind} variant="outlined" padding="md" className="space-y-3"><div className="flex justify-between"><Typography variant="subtitle" weight="semibold">{titles[group.kind]}</Typography><Typography variant="caption">Page {group.page}</Typography></div>{group.notice&&<p role="status" className="text-sm">{group.notice}</p>}{!group.hits.length&&!group.notice&&<Typography variant="bodySm" color="textSecondary">No matching results in this page.</Typography>}{group.hits.map(item=><div key={item.id} className="flex flex-wrap justify-between items-center gap-3 border-b pb-2"><div><Typography variant="bodySm" weight="semibold">{item.title}</Typography><Typography variant="caption" color="textSecondary">{kinds[item.kind]}{item.detail?` · ${item.detail}`:''}</Typography></div><div className="flex gap-2"><Button size="sm" variant="outline" onClick={()=>open(item)}>Open</Button>{!search.tripId&&item.kind==='trip'&&<Button size="sm" onClick={()=>search.selectTrip(item.id)}>Search within</Button>}</div></div>)}{['trips','expenses','receipts'].includes(group.kind)&&(!search.tripId||group.kind!=='trips')&&<div className="flex flex-wrap gap-2 items-center"><Button size="sm" variant="outline" disabled={group.page<=1} onClick={()=>search.changePage(group.kind,group.page-1)}>Previous</Button><Button size="sm" variant="outline" disabled={group.hasNext!==true||group.page>=100} onClick={()=>search.changePage(group.kind,group.page+1)}>Next</Button>{group.hasNext===null&&<Typography variant="caption">Pagination not verified.</Typography>}</div>}</Card>)}</>}
 </main>;
}
