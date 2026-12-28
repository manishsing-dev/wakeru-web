import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { notificationsApi, type NotificationItem } from '@/api/notifications';
import { useAuth } from '@/features/auth/AuthContext';
import { showToast } from '@/stores/toast.store';
import { currentCollaborationScope } from './useInvitations';
import { applyClaimWithdrawals, knownClaimWithdrawals } from '@/lib/settlementClaimNotifications';
import { readNotificationPage, readNotificationCount, readNotificationReceipt, readNotificationStats, assertNotificationSuccess,
  sameNotificationScope, notificationListKey, notificationUnreadKey, notificationStatsKey, type NotificationScope } from '@/lib/notificationReview';

export const currentNotificationScope=currentCollaborationScope;
type Filters=Parameters<typeof notificationsApi.getNotifications>[0];
const ensureScope=(scope:NotificationScope)=>{
  if(!sameNotificationScope(scope,currentNotificationScope()))throw new Error('Account or region changed. Refresh the current inbox.');
};
const useInboxScope=()=>{
  const {isAuthenticated,isInitialized}=useAuth(),scope=currentNotificationScope();
  return {scope,enabled:isInitialized&&isAuthenticated&&scope.userId!=='anon'};
};
export function useNotifications(filters?:Filters,options?:{refetchInterval?:number|false}){
  const {scope,enabled}=useInboxScope(),client=useQueryClient();
  const params={...filters,page:filters?.page??1,limit:filters?.limit??50};
  const listKey=notificationListKey(scope,params);
  const query=useQuery({
    queryKey:listKey,enabled,staleTime:30_000,refetchOnMount:'always',refetchOnWindowFocus:true,refetchOnReconnect:true,
    refetchInterval:options?.refetchInterval??false,retry:false,
    queryFn:async()=>{
      const started=Date.now(),response=await notificationsApi.getNotifications(params);
      ensureScope(scope);
      const raw=readNotificationPage<NotificationItem>(response,scope,params);
      const {payload}=applyClaimWithdrawals(raw,knownClaimWithdrawals(client,scope));
      const key=notificationUnreadKey(scope);
      if(!filters?.unreadOnly&&!filters?.type&&(client.getQueryState(key)?.dataUpdatedAt??0)<=started)client.setQueryData(key,payload.unreadCount);
      return payload;
    },
  });
  return {...query,scope,listKey,data:enabled&&sameNotificationScope(scope,currentNotificationScope())&&query.isSuccess&&!query.isError?query.data:undefined,isLoading:enabled&&query.isLoading};
}
export function useUnreadCount(){
  const {scope,enabled}=useInboxScope();
  const query=useQuery({queryKey:notificationUnreadKey(scope),enabled,staleTime:30_000,refetchOnMount:'always',refetchOnWindowFocus:true,retry:false,
    queryFn:async()=>{const response=await notificationsApi.getUnreadCount();ensureScope(scope);return readNotificationCount(response);}});
  return {...query,data:enabled&&sameNotificationScope(scope,currentNotificationScope())&&query.isSuccess&&!query.isError?query.data:undefined};
}
export function useNotificationStats(){
  const {scope,enabled}=useInboxScope();
  const query=useQuery({queryKey:notificationStatsKey(scope),enabled,staleTime:30_000,refetchOnWindowFocus:true,retry:false,
    queryFn:async()=>{const response=await notificationsApi.getNotificationStats();ensureScope(scope);return readNotificationStats(response);}});
  return {...query,data:enabled&&sameNotificationScope(scope,currentNotificationScope())&&query.isSuccess&&!query.isError?query.data:undefined};
}
type ReviewedId=string|{id:string;scope:NotificationScope};
function useNotificationChange<T,R>(call:(input:T)=>Promise<R>,read:(result:R,scope:NotificationScope,input:T)=>unknown=assertNotificationSuccess,
    reviewedScope?:(input:T)=>NotificationScope|undefined,success?:string){
  const client=useQueryClient(),{scope}=useInboxScope();
  return useMutation({
    mutationFn:async(input:T)=>{
      const reviewed=reviewedScope?.(input)??scope;ensureScope(reviewed);
      const response=await call(input);ensureScope(reviewed);read(response,reviewed,input);return response;
    },
    onSuccess:()=>{if(success&&sameNotificationScope(scope,currentNotificationScope()))showToast.info(success);},
    onError:err=>{if(sameNotificationScope(scope,currentNotificationScope()))showToast.fromError(err,'Notification change not confirmed');},
    onSettled:()=>{void client.invalidateQueries({queryKey:['notifications']});void client.invalidateQueries({queryKey:['dashboard']});},
  });
}
const reviewedId=(input:ReviewedId)=>typeof input==='string'?input:input.id;
const reviewedIdScope=(input:ReviewedId)=>typeof input==='string'?undefined:input.scope;
export const useMarkAsRead=()=>useNotificationChange(
  (input:ReviewedId)=>notificationsApi.markAsRead(reviewedId(input)),
  (response,scope,input)=>readNotificationReceipt(response,scope,reviewedId(input)),reviewedIdScope);
export const useDeleteNotification=()=>useNotificationChange((input:ReviewedId)=>notificationsApi.deleteNotification(reviewedId(input)),assertNotificationSuccess,reviewedIdScope,'Notification removed');
export const useMarkAllAsRead=()=>useNotificationChange((reviewed?:NotificationScope)=>{void reviewed;return notificationsApi.markAllAsRead();},assertNotificationSuccess,input=>input,'Read request processed');
export const useClearAllNotifications=()=>useNotificationChange((reviewed?:NotificationScope)=>{void reviewed;return notificationsApi.clearAll();},assertNotificationSuccess,input=>input,'Clear request processed');
export const useDeleteNotifications=()=>useNotificationChange((reviewed?:NotificationScope)=>{void reviewed;return notificationsApi.deleteAll();},assertNotificationSuccess,input=>input);
export const useMarkAsReadByType=()=>useNotificationChange((input:string|{type:string;scope:NotificationScope})=>notificationsApi.markAsReadByType(typeof input==='string'?input:input.type),assertNotificationSuccess,input=>typeof input==='string'?undefined:input.scope);
export const useDeleteOldNotifications=()=>useNotificationChange((input:number|{days:number;scope:NotificationScope}|undefined)=>notificationsApi.deleteOld(typeof input==='object'?input.days:input??30),assertNotificationSuccess,input=>typeof input==='object'?input.scope:undefined);
