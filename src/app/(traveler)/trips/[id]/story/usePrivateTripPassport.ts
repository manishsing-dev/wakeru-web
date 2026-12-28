'use client';

import { useQuery } from '@tanstack/react-query';
import { tripsApi } from '@/api/trips';
import { useAuth } from '@/features/auth/AuthContext';
import { getActiveQueryScope,getActiveQueryScopeRevision } from '@/lib/queryScope';
import { getAuthorizedPassportTrip, getClassicStorySlides } from './passportModel';

function currentScope() {return {...getActiveQueryScope(),revision:getActiveQueryScopeRevision()};}
function sameScope(scope: ReturnType<typeof currentScope>) {
  const current = currentScope();
  return scope.userId === current.userId && scope.region === current.region && scope.revision === current.revision;
}
export function usePrivatePassportIdentity(tripId: string) {
  const auth = useAuth();
  const scope = currentScope();
  const active = auth.isAuthenticated && auth.isInitialized && auth.user?._id === scope.userId &&
    auth.user?.isActive !== false && auth.regionCode === scope.region && scope.userId !== 'anon' && Boolean(tripId);
  return { auth, scope, active, identityKey: JSON.stringify([scope.userId,scope.region,scope.revision,tripId]) };
}
export function usePrivateTripPassport(tripId: string, scope: ReturnType<typeof currentScope>, active: boolean) {
  const query = useQuery({
    queryKey:['trips','private-passport',tripId,scope],
    enabled:active,
    queryFn:async () => {
      if (!sameScope(scope)) throw new Error('Account or region changed.');
      const response = await tripsApi.getTrip(tripId);
      if (!sameScope(scope)) throw new Error('Account or region changed.');
      if (response.success !== true) throw new Error('Trip access could not be verified.');
      return getAuthorizedPassportTrip(tripId,scope.userId,response.data?.trip);
    },
    staleTime:0, gcTime:0, refetchOnMount:'always', refetchOnWindowFocus:true, retry:false,
  });
  return {...query, data:active && sameScope(scope) && query.isSuccess && !query.isFetching ? query.data : undefined};
}
export function usePrivateClassicStory(tripId: string, scope: ReturnType<typeof currentScope>, active: boolean, title: string) {
  const query = useQuery({
    queryKey:['trips','private-classic-story',tripId,scope],
    enabled:active,
    queryFn:async () => {
      if (!sameScope(scope)) throw new Error('Account or region changed.');
      const response = await tripsApi.getTripStory(tripId);
      if (!sameScope(scope)) throw new Error('Account or region changed.');
      if (response.success !== true) throw new Error('Story access could not be verified.');
      return getClassicStorySlides(response.data?.story,title);
    },
    staleTime:0, gcTime:0, refetchOnMount:'always', refetchOnWindowFocus:true, retry:false,
  });
  return {...query, data:active && sameScope(scope) && query.isSuccess && !query.isFetching ? query.data : undefined};
}
