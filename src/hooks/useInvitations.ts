import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { invitationsApi, type TripInvitationItem } from '@/api/invitations';
import { useAuth } from '@/features/auth/AuthContext';
import { showToast } from '@/stores/toast.store';
import { getActiveQueryScope, getActiveQueryScopeRevision } from '@/lib/queryScope';
import { assertDecisionReceipt, inboxId, inboxTripId, readInboxRows, readInvitationDetail, reviewInboxRow, sameInboxScope, verifyFreshInvitation, type InboxReview } from '@/lib/collaborationInbox';

export const currentCollaborationScope=()=>({...getActiveQueryScope(),revision:getActiveQueryScopeRevision()});
export const captureInvitationReview=(row:unknown)=>reviewInboxRow(row,currentCollaborationScope());

function useInvitationRows(kind:'pending'|'sent',enabled=true){
  const {isAuthenticated,isInitialized}=useAuth();
  const scope=currentCollaborationScope(), active=isInitialized&&isAuthenticated&&scope.userId!=='anon'&&enabled;
  const query=useQuery({
    queryKey:['invitations',kind,scope],
    enabled:active,
    queryFn:async()=>{
      const response=await(kind==='pending'?invitationsApi.getPending():invitationsApi.getSent());
      if(!sameInboxScope(scope,currentCollaborationScope()))throw new Error('Account or region changed.');
      return readInboxRows<TripInvitationItem>(response,'invitations',scope);
    },
    staleTime:0,refetchOnMount:'always',refetchOnWindowFocus:true,retry:false,
  });
  return {...query,data:active&&sameInboxScope(scope,currentCollaborationScope())&&query.isSuccess&&!query.isFetching?query.data:undefined,
    isLoading:active&&(query.isLoading||query.isFetching)};
}
export const usePendingInvitations=(enabled=true)=>useInvitationRows('pending',enabled);
export const useSentInvitations=()=>useInvitationRows('sent');

export function useInvitation(invitationId:string){
  const {isAuthenticated,isInitialized}=useAuth();
  const scope=currentCollaborationScope(),active=isInitialized&&isAuthenticated&&scope.userId!=='anon'&&!!inboxId(invitationId);
  const query=useQuery({
    queryKey:['invitations','detail',invitationId,scope],enabled:active,
    queryFn:async()=>{
      const response=await invitationsApi.getById(invitationId);
      if(!sameInboxScope(scope,currentCollaborationScope()))throw new Error('Account or region changed.');
      return readInvitationDetail<TripInvitationItem>(response,invitationId);
    },
    staleTime:0,refetchOnMount:'always',refetchOnWindowFocus:true,retry:false,
  });
  return {...query,data:active&&sameInboxScope(scope,currentCollaborationScope())&&query.isSuccess&&!query.isFetching?query.data:undefined,
    isLoading:active&&(query.isLoading||query.isFetching)};
}

export function useSendInvitation(){
  const queryClient=useQueryClient();
  const scope=currentCollaborationScope();
  return useMutation({
    mutationFn:async({tripId,toUserId,email,message}:{tripId:string;toUserId?:string;email?:string;message?:string})=>{
      if(!sameInboxScope(scope,currentCollaborationScope()))throw new Error('Account or region changed.');
      const response=await invitationsApi.send({tripId,toUserId,email,message});
      assertDecisionReceipt(response);
      if(!inboxId(response.data?.invitation?._id)||inboxTripId(response.data?.invitation?.tripId)!==tripId)throw new Error('The server did not confirm the reviewed invitation. Refresh before retrying.');
      if(!sameInboxScope(scope,currentCollaborationScope()))throw new Error('Account or region changed. Refresh before retrying.');
      return response.data?.invitation;
    },
    onSuccess:()=>{void queryClient.invalidateQueries({queryKey:['invitations']});},
  });
}

type DecisionInput=string|InboxReview;
function useInvitationDecision(action:'accept'|'decline'|'cancel'){
  const queryClient=useQueryClient(),scope=currentCollaborationScope();
  return useMutation({
    mutationFn:async(input:DecisionInput)=>{
      const id=typeof input==='string'?input:input.id;
      const reviewedScope=typeof input==='string'?scope:input.scope;
      if(!inboxId(id)||!sameInboxScope(reviewedScope,currentCollaborationScope()))throw new Error('Account or region changed. Reopen the invitation.');
      const response=await invitationsApi.getById(id);
      if(!sameInboxScope(reviewedScope,currentCollaborationScope()))throw new Error('Account or region changed.');
      const row=readInvitationDetail<TripInvitationItem>(response,id);
      const reviewed=typeof input==='string'?reviewInboxRow(row,reviewedScope):input;
      if(!reviewed)throw new Error('Invitation is no longer pending. Refresh and review again.');
      const current=verifyFreshInvitation(row,reviewed,currentCollaborationScope());
      const result=await invitationsApi[action](current.id,current.updatedAt);
      if(!sameInboxScope(reviewedScope,currentCollaborationScope()))throw new Error('Account or region changed. Check the original inbox before retrying.');
      assertDecisionReceipt(result,action==='accept'?current.tripId:undefined);
      return result;
    },
    onSuccess:()=>{
      if(action==='accept')showToast.success('Invitation Accepted','You have joined the trip.');
      else showToast.info(action==='decline'?'Invitation Declined':'Invitation Cancelled');
      for(const key of ['invitations','notifications','dashboard',...(action==='accept'?['trips','ledger','settlements']:[])])
        void queryClient.invalidateQueries({queryKey:[key]});
    },
    onError:(error)=>{
      showToast.fromError(error,'Could not confirm invitation decision');
      void queryClient.invalidateQueries({queryKey:['invitations']});
      void queryClient.invalidateQueries({queryKey:['notifications']});
    },
  });
}
export const useAcceptInvitation=()=>useInvitationDecision('accept');
export const useDeclineInvitation=()=>useInvitationDecision('decline');
export const useCancelInvitation=()=>useInvitationDecision('cancel');
