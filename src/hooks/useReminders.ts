import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { remindersApi, type ReminderItem } from '@/api/reminders';
import { useAuth } from '@/features/auth/AuthContext';
import { showToast } from '@/stores/toast.store';
import { currentCollaborationScope } from './useInvitations';
import { readReminderPage, readReminderReceipt, reminderScopeMatches, type ReminderReadScope, type ReminderReceiptExpectation } from '@/lib/reminderReview';
import { queryKeys } from './queryKeys';

type Filters=Parameters<typeof remindersApi.getMyReminders>[0];
function useReminderQuery(mode:'mine'|'incoming'|'trip',filters?:Filters,tripId?:string){
  const {isAuthenticated,isInitialized}=useAuth();
  const scope=currentCollaborationScope(),enabled=isAuthenticated&&isInitialized&&scope.userId!=='anon'&&(mode!=='trip'||!!tripId);
  const params={...filters,page:filters?.page??1,limit:filters?.limit??50};
  const key=mode==='mine'?queryKeys.reminders.list(params):mode==='incoming'?queryKeys.reminders.incoming:queryKeys.reminders.byTrip(tripId||'');
  const query=useQuery({
    queryKey:[...key,scope],enabled,staleTime:0,refetchOnMount:'always',refetchOnWindowFocus:true,retry:false,
    queryFn:async()=>{
      const response=await(mode==='mine'?remindersApi.getMyReminders(params):mode==='incoming'?remindersApi.getIncomingReminders():remindersApi.getTripReminders(tripId!));
      if(!reminderScopeMatches(scope,currentCollaborationScope()))throw new Error('Account or region changed.');
      return readReminderPage<ReminderItem>(response,scope,mode,tripId);
    }
  });
  const page=enabled&&reminderScopeMatches(scope,currentCollaborationScope())&&query.isSuccess&&!query.isFetching?query.data:undefined;
  return {...query,data:page?.rows,pageInfo:page?{total:page.total,activeCount:page.activeCount,bounded:page.bounded,page:params.page,limit:params.limit}:undefined,
    isLoading:enabled&&(query.isLoading||query.isFetching)};
}
export const useReminders=(filters?:Filters)=>useReminderQuery('mine',filters);
export const useIncomingReminders=()=>useReminderQuery('incoming');
export const useTripReminders=(tripId:string)=>useReminderQuery('trip',undefined,tripId);

type Expectation=ReminderReceiptExpectation;
function useReviewedReminderMutation<T,R>(call:(input:T)=>Promise<R>,expected:(input:T)=>Expectation,reviewedScope?:(input:T)=>ReminderReadScope|undefined){
  const client=useQueryClient(),scope=currentCollaborationScope();
  return useMutation({
    mutationFn:async(input:T)=>{
      const reviewed=reviewedScope?.(input)??scope;
      if(!reminderScopeMatches(reviewed,currentCollaborationScope()))throw new Error('Account or region changed. Reopen the reminder.');
      const result=await call(input);
      if(!reminderScopeMatches(reviewed,currentCollaborationScope()))throw new Error('Account or region changed. Check the original reminder before retrying.');
      readReminderReceipt(result,reviewed,expected(input));
      return result;
    },
    onSuccess:()=>{for(const key of ['reminders','notifications','dashboard'])void client.invalidateQueries({queryKey:[key]});},
    onError:error=>{showToast.fromError(error,'Reminder not confirmed');void client.invalidateQueries({queryKey:['reminders']});}
  });
}
export const useCreateReminder=()=>useReviewedReminderMutation(remindersApi.create,input=>({status:'active',nextTriggerAt:input.nextTriggerAt,ownerOnly:true}));
export const useCreateSettlementReminder=()=>useReviewedReminderMutation(remindersApi.createSettlementReminder,()=>({status:'active',ownerOnly:true}));
export const useCreateBudgetReminder=()=>useReviewedReminderMutation(remindersApi.createBudgetReminder,()=>({status:'active',ownerOnly:true}));
export const useCompleteReminder=()=>useReviewedReminderMutation(remindersApi.complete,id=>({id,status:'completed'}));
export const usePauseReminder=()=>useReviewedReminderMutation(remindersApi.pause,id=>({id,status:'paused',ownerOnly:true}));
export const useResumeReminder=()=>useReviewedReminderMutation(remindersApi.resume,id=>({id,status:'active',ownerOnly:true}));
export const useCancelReminder=()=>useReviewedReminderMutation((input:{reminderId:string;reason?:string})=>remindersApi.cancel(input.reminderId,input.reason),input=>({id:input.reminderId,status:'cancelled',ownerOnly:true}));
export const useRescheduleReminder=()=>useReviewedReminderMutation(
  (input:{id:string;nextTriggerAt:string;timeZone:string;expectedUpdatedAt?:string;status:string;scope:ReminderReadScope})=>
    remindersApi.reschedule(input.id,{nextTriggerAt:input.nextTriggerAt,timeZone:input.timeZone,expectedUpdatedAt:input.expectedUpdatedAt}),
  input=>({id:input.id,status:input.status,nextTriggerAt:input.nextTriggerAt,ownerOnly:true}),input=>input.scope,
);
export const usePingUser=()=>useReviewedReminderMutation(
  async (input:Parameters<typeof remindersApi.pingUser>[0]&{scope?:ReminderReadScope})=>{
    const {scope:_scope,...data}=input; void _scope;
    if(!data.tripId||!data.transactionId||!data.currency||!data.amount)throw new Error('Review the exact outstanding transfer before requesting a reminder.');
    return remindersApi.pingUser(data);
  },input=>({status:'completed',ownerOnly:true,payment:input}),input=>input.scope,
);
