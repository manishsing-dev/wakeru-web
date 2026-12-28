'use client';
import { useQuery } from '@tanstack/react-query';
import apiClient from '@/api/client';
import { useAuth } from '@/features/auth/AuthContext';
import { useRegionStore } from '@/stores/region.store';
import { getActiveQueryScope, getActiveQueryScopeRevision } from '@/lib/queryScope';
import { sameClaimScope } from '@/lib/settlementClaimNotifications';
export { previewOwnedRows, previewChecklist, previewItems } from '@/lib/vendorPreviewProof';

/** Preview child reads are scoped independently, even during account/region changes.
 * An unsuccessful refresh must not render a prior account's preview or stale proof. */
export function usePreviewRead<T>(businessId:string, enabled:boolean, path:string, validate:(raw:unknown)=>T|null, keyPrefix?:readonly unknown[]){
  const {user,isAuthenticated}=useAuth();
  const region=useRegionStore(s=>s.regionCode);
  const scope=getActiveQueryScope();
  const revision=getActiveQueryScopeRevision();
  const sameScope=()=>sameClaimScope(scope,getActiveQueryScope())&&revision===getActiveQueryScopeRevision();
  const ready=enabled&&/^[A-Za-z0-9_-]+$/.test(businessId)&&Boolean(isAuthenticated&&user?._id===scope.userId&&region===scope.region);
  const query=useQuery({
    queryKey:[...(keyPrefix??['local','vendor','private-preview',path]),scope,revision],
    enabled:ready,retry:false,staleTime:0,refetchOnMount:'always',
    queryFn:async({signal})=>{
      if(!ready||!sameScope()) throw Error('Preview scope unavailable');
      const out=validate(await apiClient.get(path,{signal,regionCode:region,cache:'no-store',skipRetry:true}));
      if(out===null||!sameScope()) throw Error('Preview evidence unavailable');
      return out;
    }
  });
  return {...query,data:ready&&sameScope()&&query.isSuccess&&!query.isFetching&&!query.isPaused?query.data:undefined,
    isLoading:enabled&&(!ready||query.isLoading||query.isFetching),isError:query.isError||query.isPaused};
}
