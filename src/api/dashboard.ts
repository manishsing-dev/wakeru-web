import apiClient, { ApiResponse } from './client';
import { ITrip } from '@/types/trip.types';
import { IExpense } from '@/types/expense.types';
import { ISettlement } from '@/types/settlement.types';
import { IUser } from '@/types/user.types';

export interface DashboardBalanceSummary {
  totalOwed?: number | null;
  totalLent?: number | null;
  netBalance?: number | null;
  baseCurrency?: string | null;
  status?: string;
  byCurrency?: DashboardCurrencyBalance[];
}

export interface DashboardCurrencyBalance {
  baseCurrency: string;
  totalOwed: number;
  totalLent: number;
  netBalance: number;
}

export interface DashboardMonthlyTrendItem {
  month?: string;
  monthName?: string;
  total?: number;
}

export interface DashboardCategoryItem {
  currency?: string;
  category: string;
  totalAmount?: number;
  percentage: number;
}

export interface DashboardPendingAction {
  actionType: string;
  title: string;
  message: string;
  priority?: 'urgent' | 'normal' | string;
  count?: number;
  actionData?: {
    tab?: string;
    filter?: string;
    tripIds?: string[];
    [key: string]: unknown;
  };
}

export interface DashboardQuickStats {
  spentByCurrency?: Array<{ currency: string; total: number }>;
  totalSpentBase?: number;
  baseCurrency?: string;
  totalTrips?: number;
  totalExpenses?: number;
  totalSpent?: number;
  favoriteBuddy?: {
    displayName?: string;
    photoURL?: string;
    avatar?: string;
  };
  mostExpensiveTrip?: {
    _id?: string;
    tripId?: string;
    title?: string;
    totalSpent?: number;
    baseCurrency?: string;
  };
}

export interface DashboardTripPreview {
  _id?: string;
  tripId?: string;
  title: string;
  destination?: string;
  startDate?: string;
  endDate?: string;
  daysLeft?: number;
  totalBudget?: number;
  budget?: number;
  totalSpent?: number;
  baseCurrency?: string;
  memberCount?: number;
  memberPreviews?: Array<{
    displayName?: string;
    photoURL?: string;
    avatar?: string;
  }>;
  coverPhoto?: string;
  coverImage?: string;
  status?: string;
}

export interface DashboardData {
  stats?: {
    totalSpent?: number;
    activeTripsCount?: number;
    totalTripsCount?: number;
    pendingSettlementsCount?: number;
    netBalance?: number;
  };
  balances?: DashboardBalanceSummary;
  monthlyTrend?: DashboardMonthlyTrendItem[];
  categories?: DashboardCategoryItem[];
  activeTrips?: Array<ITrip & DashboardTripPreview>;
  recentlyCompleted?: Array<ITrip & DashboardTripPreview>;
  recentExpenses?: Array<
    IExpense & {
      tripTitle?: string;
      direction?: 'you_paid' | 'you_owe' | string;
      paidByName?: string;
    }
  >;
  pendingSettlements?: ISettlement[];
  pendingActions?: DashboardPendingAction[];
  quickStats?: DashboardQuickStats;
  user?: IUser;
}

export interface DashboardQueryParams {
  startDate?: string;
  endDate?: string;
  tripId?: string;
  currency?: string;
  sections?: string;
  refresh?: '1' | 'true' | boolean;
  tripStatus?: string;
  [key: string]: string | number | boolean | undefined;
}

export const dashboardApi = {
  getDashboard: async (
    params?: DashboardQueryParams,
  ): Promise<ApiResponse<DashboardData>> => {
    return apiClient.get('/dashboard', { params });
  },
  getSummary: async (
    params?: DashboardQueryParams,
  ): Promise<ApiResponse<Pick<DashboardData, 'quickStats' | 'stats' | 'user'>>> => {
    return apiClient.get('/dashboard/summary', { params });
  },
  getBalances: async (
    params?: DashboardQueryParams,
  ): Promise<ApiResponse<Pick<DashboardData, 'balances'>>> => {
    return apiClient.get('/dashboard/balances', { params });
  },
  getTrips: async (
    params?: DashboardQueryParams,
  ): Promise<
    ApiResponse<Pick<DashboardData, 'activeTrips' | 'recentlyCompleted' | 'quickStats'>>
  > => {
    return apiClient.get('/dashboard/trips', { params });
  },
  getAnalytics: async (
    params?: DashboardQueryParams,
  ): Promise<
    ApiResponse<Pick<DashboardData, 'monthlyTrend' | 'categories' | 'recentExpenses'>>
  > => {
    return apiClient.get('/dashboard/analytics', { params });
  },
  getActions: async (
    params?: DashboardQueryParams,
  ): Promise<ApiResponse<Pick<DashboardData, 'pendingActions' | 'pendingSettlements'>>> => {
    return apiClient.get('/dashboard/actions', { params });
  },
};
