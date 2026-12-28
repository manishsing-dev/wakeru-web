import type { QueryClient } from '@tanstack/react-query';
import type { NotificationItem } from '../api/notifications';
import { notificationKeyMatches, notificationUnreadKey } from './notificationReview.ts';
import { getActiveQueryScope, getActiveQueryScopeRevision, type QueryScope } from './queryScope.ts';

export interface ClaimWithdrawal {
  accountId: string;
  tripId: string;
  transactionId: string;
  claimId: string;
}
interface NotificationPayload {notifications:NotificationItem[];unreadCount?:number;[key:string]:unknown}

export function sameClaimScope(a:QueryScope,b:QueryScope):boolean {
  return a.userId===b.userId && a.region===b.region && a.userId!=='anon';
}
const guardKey=(scope:QueryScope)=>['notifications','verified-withdrawals',{userId:scope.userId,region:scope.region}] as const;
const sameWithdrawal=(a:ClaimWithdrawal,b:ClaimWithdrawal)=>a.accountId===b.accountId&&a.tripId===b.tripId&&a.transactionId===b.transactionId&&a.claimId===b.claimId;

function matches(item:NotificationItem,claim:ClaimWithdrawal) {
  return item.userId===claim.accountId &&
    (item.type==='PAYMENT_REMINDER'||item.type==='SETTLEMENT_REQUEST') &&
    item.data?.tripId===claim.tripId && item.data?.transactionId===claim.transactionId && item.data?.claimId===claim.claimId;
}

/** Patch only the exact committed, named claim; preserve replacement and unrelated records. */
export function applyClaimWithdrawals<T>(payload:T,closed:ReadonlyArray<ClaimWithdrawal>):{payload:T;unreadIds:string[]} {
  const unread=new Set<string>();
  const patch=(items:NotificationItem[])=>{
    let changed=false;
    const next=items.map(item=>{
      if(!closed.some(claim=>matches(item,claim)))return item;
      if(!item.isRead && !item.read && (item._id||item.id))unread.add(item._id||item.id!);
      if(item.isRead && item.isActionable===false && (item.actionButtons?.length??0)===0 && item.data?.claimStatus==='withdrawn')return item;
      changed=true;
      return {...item,isRead:true,read:true,isActionable:false,actionButtons:[],data:{...item.data,claimStatus:'withdrawn'}};
    });
    return changed?next:items;
  };
  if(Array.isArray(payload))return {payload:patch(payload as NotificationItem[]) as T,unreadIds:[...unread]};
  if(payload && typeof payload==='object' && 'notifications' in payload && Array.isArray(payload.notifications)){
    const obj=payload as NotificationPayload;
    const notifications=patch(obj.notifications);
    if(notifications===obj.notifications)return {payload,unreadIds:[]};
    const count=typeof obj.unreadCount==='number'&&Number.isFinite(obj.unreadCount)
      ? Math.max(0,obj.unreadCount-unread.size):obj.unreadCount;
    return {payload:{...obj,notifications,...(typeof count==='number'?{unreadCount:count}:{})} as T,unreadIds:[...unread]};
  }
  return {payload,unreadIds:[]};
}
export function knownClaimWithdrawals(queryClient:QueryClient,scope:QueryScope):ClaimWithdrawal[] {
  return queryClient.getQueryData<ClaimWithdrawal[]>(guardKey(scope))||[];
}

/** Store a short-lived, account-scoped query cache guard. Delayed GET responses
 * during this session cannot make this exact closed claim actionable again. */
export async function applyCommittedClaimWithdrawal(queryClient:QueryClient,scope:QueryScope,claim:ClaimWithdrawal) {
  if(claim.accountId!==scope.userId||!sameClaimScope(scope,getActiveQueryScope()))return;
  const current={...scope,revision:getActiveQueryScopeRevision()};
  const listFilter={predicate:(query:{queryKey:readonly unknown[]})=>notificationKeyMatches(query.queryKey,current,'list')};
  const unreadKey=notificationUnreadKey(current);
  await queryClient.cancelQueries(listFilter);
  await queryClient.cancelQueries({queryKey:unreadKey,exact:true});
  if(!sameClaimScope(scope,getActiveQueryScope())||current.revision!==getActiveQueryScopeRevision())return;
  queryClient.setQueryData<ClaimWithdrawal[]>(guardKey(scope),old=>old?.some(existing=>sameWithdrawal(existing,claim))?old:[...(old||[]),claim]);
  const unread=new Set<string>();
  for(const [key,payload] of queryClient.getQueriesData(listFilter)){
    const patched=applyClaimWithdrawals(payload,[claim]);
    for(const id of patched.unreadIds)unread.add(id);
    if(patched.payload!==payload)queryClient.setQueryData(key,patched.payload);
  }
  if(unread.size>0)queryClient.setQueryData<number>(unreadKey,old=>
    typeof old==='number'&&Number.isFinite(old)?Math.max(0,old-unread.size):old);
}
