import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { dashboardApi, type DashboardQueryParams } from '@/api/dashboard';
import { useAuth } from '@/features/auth/AuthContext';
import { queryKeys } from './queryKeys';

export function useDashboard(filters?: DashboardQueryParams) {
  const { isAuthenticated, isInitialized } = useAuth();

  return useQuery({
    queryKey: queryKeys.dashboard.full(filters),
    enabled: isInitialized && isAuthenticated,
    queryFn: async () => {
      const response = await dashboardApi.getDashboard(filters);
      return response.data;
    },
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  });
}

export function useDashboardSummary(filters?: DashboardQueryParams) {
  const { isAuthenticated, isInitialized } = useAuth();

  return useQuery({
    queryKey: queryKeys.dashboard.summary(filters),
    enabled: isInitialized && isAuthenticated,
    queryFn: async () => {
      const response = await dashboardApi.getSummary(filters);
      return response.data;
    },
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  });
}

export function useDashboardBalances(filters?: DashboardQueryParams) {
  const { isAuthenticated, isInitialized } = useAuth();

  return useQuery({
    queryKey: queryKeys.dashboard.balances(filters),
    enabled: isInitialized && isAuthenticated,
    queryFn: async () => {
      const response = await dashboardApi.getBalances(filters);
      return response.data;
    },
    staleTime: 25_000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  });
}

export function useDashboardTrips(filters?: DashboardQueryParams) {
  const { isAuthenticated, isInitialized } = useAuth();

  return useQuery({
    queryKey: queryKeys.dashboard.trips(filters),
    enabled: isInitialized && isAuthenticated,
    queryFn: async () => {
      const response = await dashboardApi.getTrips(filters);
      return response.data;
    },
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  });
}

export function useDashboardAnalytics(filters?: DashboardQueryParams) {
  const { isAuthenticated, isInitialized } = useAuth();

  return useQuery({
    queryKey: queryKeys.dashboard.analytics(filters),
    enabled: isInitialized && isAuthenticated,
    queryFn: async () => {
      const response = await dashboardApi.getAnalytics(filters);
      return response.data;
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  });
}

export function useDashboardActions(filters?: DashboardQueryParams) {
  const { isAuthenticated, isInitialized } = useAuth();

  return useQuery({
    queryKey: queryKeys.dashboard.actions(filters),
    enabled: isInitialized && isAuthenticated,
    queryFn: async () => {
      const response = await dashboardApi.getActions(filters);
      return response.data;
    },
    staleTime: 25_000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  });
}
