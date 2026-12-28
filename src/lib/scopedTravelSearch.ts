/** Explicit online search of one verified trip. Read-only, bounded projections;
 * no persistence, global private index, hidden fields or live mutations. */
export type SearchKind='trip'|'person'|'expense'|'receipt'|'transfer';
export type SearchGroupKind='trips'|'people'|'expenses'|'receipts'|'transfers';
export type SearchHit={kind:SearchKind;id:string;title:string;detail:string};
export type SearchGroup={kind:SearchGroupKind;hits:SearchHit[];page:number;hasNext:boolean|null;notice?:string};
export type TravelSearchResult={tripId?:string;tripTitle?:string;groups:SearchGroup[];denied?:boolean};
export interface TravelSearchApi{
 trips(term:string,page:number):Promise<unknown>;trip(id:string):Promise<unknown>;expenses(id:string,term:string,page:number):Promise<unknown>;receipts(id:string,page:number):Promise<unknown>;settlement(id:string):Promise<unknown>;
}
type Row=Record<string,unknown>;
const record=(x:unknown):Row|null=>x&&typeof x==='object'&&!Array.isArray(x)?x as Row:null;
export const searchEntityId=(x:unknown):x is string=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const idOf=(r:Row)=>{const id=r._id??r.id;return searchEntityId(id)&&(r._id===undefined||r.id===undefined||r._id===r.id)?id:null;};
const label=(x:unknown,max=120)=>typeof x==='string'?Array.from(x.slice(0,max*3)).map(c=>{const n=c.codePointAt(0)??0;return n<32||n===127?' ':c;}).join('').trim().slice(0,max):'';
export const normalizedSearchTerm=(x:string)=>label(x,80).toLocaleLowerCase();
const matches=(term:string,...fields:string[])=>fields.some(x=>x.toLocaleLowerCase().includes(term));
const data=(x:unknown)=>{const r=record(x),d=record(r?.data);if(r?.success!==true||!d)throw Error('Search unavailable');return d;};
const active=(m:Row)=>m.isActive===true||m.isActive===undefined;
function activeMember(trip:Row,userId:string):Row|null{
 if(!Array.isArray(trip.members))return null;
 const found=trip.members.map(record).filter(m=>m?.userId===userId),candidate=found[0]??null;
 return found.length===1&&candidate&&active(candidate)?candidate:null;
}
function listMembership(trip:Row,userId:string){return Array.isArray(trip.members)&&trip.members.length>0?!!activeMember(trip,userId):trip.ownerId===userId;}
function rows(value:unknown,key:(row:Row)=>string|null){
 if(!Array.isArray(value))throw Error('Invalid rows');
 const map=new Map<string,Row>(),duplicates=new Set<string>();
 for(const x of value){const row=record(x),id=row&&key(row);if(!row||!id)continue;if(map.has(id))duplicates.add(id);else map.set(id,row);}
 return [...map].filter(([id])=>!duplicates.has(id)).map(([,row])=>row);
}
function pageNext(value:unknown,page:number):boolean|null{const p=record(value);if(!p||p.page!==page)return null;if(typeof p.hasMore==='boolean')return p.hasMore;const pages=p.totalPages??p.pages;return typeof pages==='number'&&Number.isSafeInteger(pages)&&pages>=0?page<pages:null;}
const group=(kind:SearchGroupKind,hits:SearchHit[],page=1,hasNext:boolean|null=false,notice?:string):SearchGroup=>({kind,hits:hits.slice(0,50),page,hasNext,...(notice||hits.length>50?{notice:notice||'Only the first 50 matches in this response are displayed.'}:{})});
const unavailable=(kind:SearchGroupKind,page=1)=>group(kind,[],page,null,'This source could not be verified. Retry search.');
const hit=(kind:SearchKind,id:string,title:string,detail:string):SearchHit=>({kind,id,title,detail});
function canSearchExpense(row:Row,userId:string){
 if(row.paidBy===userId||record(row.paidBy)?.userId===userId||record(row.paidBy)?._id===userId)return true;
 const methods=[row.splitMethod,row.splitType].flatMap(v=>typeof v==='string'?[v.toLowerCase()]:[]);
 if(row.isPrivate===true||row.visibility==='private'||row.isPersonal===true||methods.includes('personal'))return false;
 return methods.some(m=>['equal','percentage','exact','shares','itemized'].includes(m))||row.isPersonal===false||row.visibility==='shared';
}
export interface TravelSearchRequest{term:string;userId:string;tripId?:string;page?:number;focus?:SearchGroupKind}
export async function searchTravel(api:TravelSearchApi,req:TravelSearchRequest,current:()=>boolean):Promise<TravelSearchResult|null>{
 const term=normalizedSearchTerm(req.term),page=req.page??1,userId=req.userId;
 if(!current()||!searchEntityId(userId)||term.length<2||!Number.isSafeInteger(page)||page<1||page>100)return null;
 if(!req.tripId){
  try{const p=data(await api.trips(term,page));if(!current())return null;
   const hits=rows(p.trips,idOf).flatMap(row=>{const title=label(row.title??row.name),detail=label(row.destination??row.country);return listMembership(row,userId)&&title&&matches(term,title,detail)?[hit('trip',idOf(row)!,title,detail)]:[];});
   return {groups:[group('trips',hits,page,pageNext(p.pagination,page))]};
  }catch{return current()?{groups:[unavailable('trips',page)]}:null;}
 }
 const tripId=req.tripId;
 if(!searchEntityId(tripId))return{tripId,groups:[],denied:true};
 let trip:Row;
 try{const p=data(await api.trip(tripId));if(!current())return null;const verified=record(p.trip);if(!verified||idOf(verified)!==tripId||!activeMember(verified,userId))return{tripId,groups:[],denied:true};trip=verified;}
 catch{return current()?{tripId,groups:[],denied:true}:null;}
 if(!current())return null;
 const tripTitle=label(trip.title??trip.name)||'Selected trip',member=activeMember(trip,userId)!;
 const people=rows(trip.members,r=>searchEntityId(r.userId)?r.userId:null).filter(active);
 const names=new Map(people.flatMap(r=>searchEntityId(r.userId)?[[r.userId,label(r.displayName??r.name)||'Trip member'] as const]:[]));
 const financial=['owner','admin','organizer','editor','member'].includes(String(member.role));
 const groups:SearchGroup[]=[],focus=req.focus;
 if(!focus){const detail=label(trip.destination??trip.country);groups.push(group('trips',matches(term,tripTitle,detail)?[hit('trip',tripId,tripTitle,detail)]:[]));groups.push(group('people',people.flatMap(r=>{const id=String(r.userId),name=names.get(id)!;return matches(term,name)?[hit('person',id,name,'Active trip member')]:[];})));}
 if(!financial){if(!focus)for(const kind of ['expenses','receipts','transfers'] as const)groups.push(group(kind,[],1,false,'Financial search is unavailable for this role.'));return{tripId,tripTitle,groups};}
 const jobs:Promise<SearchGroup>[]=[];
 const fetchPage=async(kind:'expenses'|'receipts',fetcher:()=>Promise<unknown>,key:(row:Row)=>string|null,project:(row:Row)=>SearchHit[])=>{
  if(!current())return unavailable(kind,page);
  try{const p=data(await fetcher());if(!current())return unavailable(kind,page);return group(kind,rows(p[kind]??(kind==='expenses'?p.items:undefined),key).flatMap(project),page,pageNext(p.pagination,page));}catch{return unavailable(kind,page);}
 };
 if(!focus||focus==='expenses')jobs.push(fetchPage('expenses',()=>api.expenses(tripId,term,page),idOf,r=>{const title=label(r.title),category=label(r.category,40);return r.tripId===tripId&&r.isArchived!==true&&canSearchExpense(r,userId)&&title&&matches(term,title,category)?[hit('expense',idOf(r)!,title,category)]:[];}));
 if(!focus||focus==='receipts')jobs.push(fetchPage('receipts',()=>api.receipts(tripId,page),r=>searchEntityId(r.receiptId)?r.receiptId:null,r=>{const title=label(record(r.ocrData)?.merchantName)||'Receipt',status=label(r.status,40);return r.tripId===tripId&&r.userId===userId&&matches(term,title,status)?[hit('receipt',String(r.receiptId),title,status)]:[];}));
 if(!focus)jobs.push((async()=>{if(!current())return unavailable('transfers');try{const p=data(await api.settlement(tripId));if(!current())return unavailable('transfers');const plan=record(p.settlement);if(!plan||plan.tripId!==tripId||plan.isStale!==false||plan.localPreview===true)return unavailable('transfers');return group('transfers',rows(plan.transactions,idOf).flatMap(r=>{if(!searchEntityId(r.from)||!searchEntityId(r.to)||r.from===r.to||(r.from!==userId&&r.to!==userId)||!names.has(r.from)||!names.has(r.to)||!['pending','initiated','confirmed','disputed','rejected'].includes(String(r.status)))return[];const title=`${names.get(r.from)} → ${names.get(r.to)}`,status=label(r.status,40);return matches(term,title,status)?[hit('transfer',idOf(r)!,title,status)]:[];}));}catch{return unavailable('transfers');}})());
 const fetched=await Promise.all(jobs);if(!current())return null;return {tripId,tripTitle,groups:[...groups,...fetched]};
}
