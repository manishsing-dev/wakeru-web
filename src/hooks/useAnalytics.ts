import { useQuery } from '@tanstack/react-query';
import { analyticsApi, type AnalyticsQueryParams } from '@/api/analytics';
import { useAuth } from '@/features/auth/AuthContext';
import { getActiveQueryScope, getActiveQueryScopeRevision } from '@/lib/queryScope';

/** Scope retained period results to the exact current account and region too. */
function useAnalyticsPeriodScope() {
  const { user, regionCode, isAuthenticated, isInitialized } = useAuth();
  const scope = { ...getActiveQueryScope(), revision: getActiveQueryScopeRevision() };
  const enabled = Boolean(isInitialized && isAuthenticated && user?._id && scope.userId === user._id && scope.region === regionCode);
  const scopeCurrent = () => {
    const current = getActiveQueryScope();
    return enabled && current.userId === scope.userId && current.region === scope.region && getActiveQueryScopeRevision() === scope.revision;
  };
  const ensureScope = () => {
    if (!scopeCurrent()) throw new Error('Current analytics account or region changed. Refresh the selected period.');
  };
  return { scope, enabled, ensureScope, scopeCurrent };
}

export function useQuickStats() {
  return useQuery({
    queryKey: ['analytics', 'quick-stats'],
    queryFn: async () => {
      const response = await analyticsApi.getQuickStats();
      return response.data;
    },
    staleTime: 30000,
  });
}

export function useUserAnalytics(filters?: AnalyticsQueryParams) {
  const { scope, enabled, ensureScope, scopeCurrent } = useAnalyticsPeriodScope();
  const query = useQuery({
    queryKey: ['analytics', 'user', filters, scope],
    enabled,
    queryFn: async () => {
      ensureScope();
      const response = await analyticsApi.getUserAnalytics(filters);
      ensureScope();
      return response.data;
    },
    staleTime: 60000,
  });
  return { ...query, data: scopeCurrent() ? query.data : undefined };
}

export function useTripAnalyticsSummary(
  tripId: string,
  filters?: AnalyticsQueryParams,
) {
  return useQuery({
    queryKey: ['analytics', 'trip', tripId, filters],
    queryFn: async () => {
      const response = await analyticsApi.getTripAnalyticsSummary(
        tripId,
        filters,
      );
      return response.data;
    },
    enabled: Boolean(tripId),
    staleTime: 30000,
  });
}

export function useYearlySummary(year: number) {
  const { scope, enabled, ensureScope, scopeCurrent } = useAnalyticsPeriodScope();
  const query = useQuery({
    queryKey: ['analytics', 'yearly', year, scope],
    enabled,
    queryFn: async () => {
      ensureScope();
      const response = await analyticsApi.getYearlySummary(year);
      ensureScope();
      return response.data;
    },
    staleTime: 300000,
  });
  return { ...query, data: scopeCurrent() ? query.data : undefined };
}
