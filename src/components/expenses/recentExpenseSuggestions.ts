/** Only an actor's own verified recent expense titles/categories and an
 * explicitly reusable equal/personal split; never amount, payer, FX or notes. */
type Row=Record<string,unknown>;
const record=(x:unknown):Row|null=>x&&typeof x==='object'&&!Array.isArray(x)?x as Row:null;
const validId=(x:unknown):x is string=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const keys=['food','transport','stay','activity','shopping','health','other'] as const;
export type RecentCategory=typeof keys[number];
export type RecentExpenseSuggestion={title:string;category:RecentCategory;split?:{method:'equal';memberIds:string[]}|{method:'personal'};id:string};
const payload=(x:unknown)=>{const r=record(x);return r?.success===true?record(r.data):null;};
const active=(m:Row)=>m.isActive===true||m.isActive===undefined;
const mayEdit=(m:Row)=>active(m)&&['owner','admin','organizer','editor','member'].includes(String(m.role));
export function recentExpenseSuggestions(trip:unknown,rows:unknown,tripId:string,userId:string):RecentExpenseSuggestion[]{
 const plan=record(trip);
 if(!plan||plan._id!==tripId||!validId(tripId)||!validId(userId)||!Array.isArray(plan.members)||!Array.isArray(rows)||plan.isArchived===true)return [];
 const roster=plan.members.map(record).filter((m):m is Row=>!!m&&active(m)&&validId(m.userId));
 const ids=new Set(roster.map(m=>String(m.userId)));
 if(ids.size!==roster.length||!roster.some(m=>m.userId===userId&&mayEdit(m)))return [];
 const unique=new Map<string,Row>(),duplicate=new Set<string>(),titles=new Set<string>(),result:RecentExpenseSuggestion[]=[];
 for(const x of rows.slice(0,20)){const r=record(x),k=r?._id??r?.id;if(!r||!validId(k)||(r._id!==undefined&&r.id!==undefined&&r._id!==r.id))continue;if(unique.has(k))duplicate.add(k);else unique.set(k,r);}
 const recent=[...unique].filter(([k])=>!duplicate.has(k)).sort((a,b)=>(Date.parse(String(b[1].date??b[1].createdAt))||0)-(Date.parse(String(a[1].date??a[1].createdAt))||0));
 for(const [id,r] of recent){
  if(r.tripId!==tripId||r.paidBy!==userId||r.isArchived===true||!Number.isFinite(Date.parse(String(r.date??r.createdAt))))continue;
  const title=typeof r.title==='string'?Array.from(r.title.slice(0,240)).map(c=>(c.codePointAt(0)??0)<32?' ':c).join('').trim().slice(0,100):'';
  const category=r.category as RecentCategory;
  if(!title||!keys.includes(category))continue;
  const key=JSON.stringify([title.toLowerCase(),category]);if(titles.has(key))continue;titles.add(key);
  const suggestion:RecentExpenseSuggestion={id,title,category};
  const method=String(r.splitMethod??r.splitType??'').toLowerCase();
  if(method==='personal')suggestion.split={method:'personal'};
  if(method==='equal'&&Array.isArray(r.splits)){
   const memberIds=r.splits.map(record).map(s=>s?.userId);
   if(memberIds.length&&memberIds.length<=100&&memberIds.every(validId)&&new Set(memberIds).size===memberIds.length&&memberIds.every(m=>ids.has(m)))suggestion.split={method:'equal',memberIds:memberIds as string[]};
  }
  result.push(suggestion);if(result.length===5)break;
 }
 return result;
}
export async function readRecentExpenseSuggestions(api:{trip(id:string):Promise<unknown>;expenses(id:string,userId:string):Promise<unknown>},tripId:string,userId:string,current:()=>boolean):Promise<RecentExpenseSuggestion[]|null>{
 if(!validId(tripId)||!validId(userId)||!current())return null;
 try{
  const trip=payload(await api.trip(tripId))?.trip;if(!current())return null;
  const plan=record(trip),members=Array.isArray(plan?.members)?plan.members.map(record).filter(m=>m?.userId===userId):[];
  if(!plan||plan._id!==tripId||plan.isArchived===true||members.length!==1||!members[0]||!mayEdit(members[0]))return null;
  const expenses=payload(await api.expenses(tripId,userId));if(!current()||!expenses||!Array.isArray(expenses.expenses??expenses.items))return null;
  return recentExpenseSuggestions(trip,expenses.expenses??expenses.items,tripId,userId);
 }catch{return null;}
}
export function reviewedRecentSplit(suggestion:RecentExpenseSuggestion,memberIds:readonly string[],currentPayer:string,userId:string){
 if(currentPayer!==userId||!suggestion.split)return null;
 const current=new Set(memberIds);if(!current.has(userId)||current.size!==memberIds.length||memberIds.some(m=>!validId(m)))return null;
 if(suggestion.split.method==='personal')return {method:'personal' as const};
 return suggestion.split.memberIds.length&&suggestion.split.memberIds.every(m=>current.has(m))?{method:'equal' as const,memberIds:[...suggestion.split.memberIds]}:null;
}
