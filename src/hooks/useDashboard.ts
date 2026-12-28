import { useQuery } from '@tanstack/react-query';
import { dashboardApi, type DashboardQueryParams } from '@/api/dashboard';
import { useAuth } from '@/features/auth/AuthContext';
import { queryKeys } from './queryKeys';
import { currentCollaborationScope } from './useInvitations';
import { sameNotificationScope } from '@/lib/notificationReview';

import { readDashboardResponse } from '@/lib/dashboardReview';
export { readDashboardResponse } from '@/lib/dashboardReview';
function useDashboardQuery<T>(key:readonly unknown[],fetcher:()=>Promise<{success?:boolean;data?:T}>,staleTime:number,required?:keyof T){
  const {isAuthenticated,isInitialized}=useAuth(),scope=currentCollaborationScope(),enabled=isAuthenticated&&isInitialized&&scope.userId!=='anon';
  const queryKey=[...key,scope] as const;
  const query=useQuery({queryKey,enabled,staleTime,refetchOnWindowFocus:true,retry:false,
    queryFn:async()=>{const response=await fetcher();if(!sameNotificationScope(scope,currentCollaborationScope()))throw new Error('Account or region changed.');return readDashboardResponse(response,required);}});
  return {...query,scope,queryKey,data:enabled&&sameNotificationScope(scope,currentCollaborationScope())&&query.isSuccess&&!query.isError?query.data:undefined};
}
export function useDashboard(filters?: DashboardQueryParams) {
  return useDashboardQuery(queryKeys.dashboard.full(filters),()=>dashboardApi.getDashboard(filters),30_000,'quickStats');
}
export function useDashboardSummary(filters?: DashboardQueryParams) {
  return useDashboardQuery(queryKeys.dashboard.summary(filters),()=>dashboardApi.getSummary(filters),30_000,'quickStats');
}
export function useDashboardBalances(filters?: DashboardQueryParams) {
  return useDashboardQuery(queryKeys.dashboard.balances(filters),()=>dashboardApi.getBalances(filters),25_000,'balances');
}
export function useDashboardTrips(filters?: DashboardQueryParams) {
  return useDashboardQuery(queryKeys.dashboard.trips(filters),()=>dashboardApi.getTrips(filters),30_000,'activeTrips');
}
export function useDashboardAnalytics(filters?: DashboardQueryParams) {
  return useDashboardQuery(queryKeys.dashboard.analytics(filters),()=>dashboardApi.getAnalytics(filters),60_000,'categories');
}
export function useDashboardActions(filters?: DashboardQueryParams) {
  return useDashboardQuery(queryKeys.dashboard.actions(filters),()=>dashboardApi.getActions(filters),25_000,'pendingActions');
}
