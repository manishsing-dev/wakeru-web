import { useQuery } from '@tanstack/react-query';
import { dashboardApi, type DashboardQueryParams } from '@/api/dashboard';
import { useAuth } from '@/features/auth/AuthContext';

export function useDashboard(filters?: DashboardQueryParams) {
  const { isAuthenticated, isInitialized } = useAuth();

  return useQuery({
    queryKey: ['dashboard', filters],
    enabled: isInitialized && isAuthenticated,
    queryFn: async () => {
      const response = await dashboardApi.getDashboard(filters);
      return response.data;
    },
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
}

export function useDashboardSummary(filters?: DashboardQueryParams) {
  const { isAuthenticated, isInitialized } = useAuth();

  return useQuery({
    queryKey: ['dashboard', 'summary', filters],
    enabled: isInitialized && isAuthenticated,
    queryFn: async () => {
      const response = await dashboardApi.getSummary(filters);
      return response.data;
    },
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
}

export function useDashboardBalances(filters?: DashboardQueryParams) {
  const { isAuthenticated, isInitialized } = useAuth();

  return useQuery({
    queryKey: ['dashboard', 'balances', filters],
    enabled: isInitialized && isAuthenticated,
    queryFn: async () => {
      const response = await dashboardApi.getBalances(filters);
      return response.data;
    },
    staleTime: 15_000,
    refetchOnWindowFocus: false,
  });
}

export function useDashboardTrips(filters?: DashboardQueryParams) {
  const { isAuthenticated, isInitialized } = useAuth();

  return useQuery({
    queryKey: ['dashboard', 'trips', filters],
    enabled: isInitialized && isAuthenticated,
    queryFn: async () => {
      const response = await dashboardApi.getTrips(filters);
      return response.data;
    },
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
}

export function useDashboardAnalytics(filters?: DashboardQueryParams) {
  const { isAuthenticated, isInitialized } = useAuth();

  return useQuery({
    queryKey: ['dashboard', 'analytics', filters],
    enabled: isInitialized && isAuthenticated,
    queryFn: async () => {
      const response = await dashboardApi.getAnalytics(filters);
      return response.data;
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
}

export function useDashboardActions(filters?: DashboardQueryParams) {
  const { isAuthenticated, isInitialized } = useAuth();

  return useQuery({
    queryKey: ['dashboard', 'actions', filters],
    enabled: isInitialized && isAuthenticated,
    queryFn: async () => {
      const response = await dashboardApi.getActions(filters);
      return response.data;
    },
    staleTime: 15_000,
    refetchOnWindowFocus: false,
  });
}
