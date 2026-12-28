import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { joinRequestsApi, type JoinRequestItem } from '@/api/joinRequests';
import { useAuth } from '@/features/auth/AuthContext';
import { showToast } from '@/stores/toast.store';
import { queryKeys } from './queryKeys';
import { currentCollaborationScope } from './useInvitations';
import { assertDecisionReceipt, inboxId, readInboxRows, reviewInboxRow, sameInboxScope, verifyFreshInvitation, type InboxReview } from '@/lib/collaborationInbox';

export async function refreshResolvedJoinRequest(queryClient: QueryClient, tripId: string, requestId: string, scope=currentCollaborationScope()) {
  if(!sameInboxScope(scope,currentCollaborationScope()))return;
  const keys = [[...queryKeys.trips.adminJoinRequests(),scope.revision], [...queryKeys.trips.joinRequests(tripId),scope.revision]];
  for (const key of keys) {
    await queryClient.cancelQueries({ queryKey: key, exact: true });
    if(!sameInboxScope(scope,currentCollaborationScope()))return;
    queryClient.setQueryData<JoinRequestItem[]>(key, rows=>rows?.filter(row=>row._id!==requestId));
    void queryClient.invalidateQueries({ queryKey: key, exact: true });
  }
  for(const key of ['trips','notifications','dashboard'])void queryClient.invalidateQueries({queryKey:[key]});
}

function useJoinRows(tripId?:string,enabled=true){
  const {isAuthenticated,isInitialized}=useAuth();
  const scope=currentCollaborationScope(),active=isInitialized&&isAuthenticated&&scope.userId!=='anon'&&enabled&&
    (tripId===undefined||Boolean(inboxId(tripId)));
  const query=useQuery({
    queryKey:[...(tripId===undefined?queryKeys.trips.adminJoinRequests():queryKeys.trips.joinRequests(tripId)),scope.revision],
    enabled:active,retry:false,staleTime:0,refetchOnMount:'always',refetchOnWindowFocus:true,
    queryFn:async()=>{
      const response=await(tripId===undefined?joinRequestsApi.getAllAdminPending():joinRequestsApi.getPending(tripId));
      if(!sameInboxScope(scope,currentCollaborationScope()))throw new Error('Account or region changed.');
      return readInboxRows<JoinRequestItem>(response,'requests',scope,tripId);
    }
  });
  return {...query,data:active&&sameInboxScope(scope,currentCollaborationScope())&&query.isSuccess&&!query.isFetching?query.data:undefined,
    isLoading:active&&(query.isLoading||query.isFetching)};
}
export const useAdminJoinRequests=(enabled=true)=>useJoinRows(undefined,enabled);
export const usePendingJoinRequests=(tripId:string,enabled=true)=>useJoinRows(tripId,enabled);

export async function decideJoinRequest(review:InboxReview,action:'approve'|'reject'){
  if(!sameInboxScope(review.scope,currentCollaborationScope()))throw new Error('Account or region changed. Reopen the join request.');
  const response=await joinRequestsApi.getPending(review.tripId);
  if(!sameInboxScope(review.scope,currentCollaborationScope()))throw new Error('Account or region changed.');
  const rows=readInboxRows<JoinRequestItem>(response,'requests',review.scope,review.tripId);
  const fresh=verifyFreshInvitation(rows.find(row=>row._id===review.id),review,currentCollaborationScope());
  const result=await joinRequestsApi[action](fresh.tripId,fresh.id,fresh.updatedAt);
  if(!sameInboxScope(review.scope,currentCollaborationScope()))throw new Error('Account or region changed. Review the original request before retrying.');
  assertDecisionReceipt(result,action==='approve'?review.tripId:undefined);
  return result;
}
function useJoinDecision(tripId:string,action:'approve'|'reject'){
  const queryClient=useQueryClient(),scope=currentCollaborationScope();
  return useMutation({
    mutationFn:async(input:string|InboxReview)=>{
      if(!sameInboxScope(scope,currentCollaborationScope()))throw new Error('Account or region changed.');
      let review:InboxReview|null;
      if(typeof input==='string'){
        const response=await joinRequestsApi.getPending(tripId);
        const rows=readInboxRows<JoinRequestItem>(response,'requests',scope,tripId);
        review=reviewInboxRow(rows.find(row=>row._id===input),scope);
      }else review=input;
      if(!review||review.tripId!==tripId)throw new Error('Join request no longer available.');
      return decideJoinRequest(review,action);
    },
    onSuccess:async(_result,input)=>{
      await refreshResolvedJoinRequest(queryClient,tripId,typeof input==='string'?input:input.id,typeof input==='string'?scope:input.scope);
      if(action==='approve')showToast.success('Request Approved','Member has joined the trip.');
      else showToast.info('Request Declined');
    },
    onError:error=>{
      showToast.fromError(error,'Could not confirm join request');
      void queryClient.invalidateQueries({queryKey:['admin-join-requests']});
      void queryClient.invalidateQueries({queryKey:['trips']});
      void queryClient.invalidateQueries({queryKey:['notifications']});
    }
  });
}
export const useApproveJoinRequest=(tripId:string)=>useJoinDecision(tripId,'approve');
export const useRejectJoinRequest=(tripId:string)=>useJoinDecision(tripId,'reject');
