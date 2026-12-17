import { useCallback, useMemo, useState, useSyncExternalStore } from 'react';
import { useAuth } from '@/features/auth/AuthContext';
import { useDashboard } from './useDashboard';
import type { ITrip } from '@/types/trip.types';

export type UserJourneyState =
  | 'NEW_USER'
  | 'NEW_USER_JOINED_TRIP'
  | 'NEW_USER_CREATED_TRIP'
  | 'ACTIVE_USER'
  | 'RETURNING_USER';

export interface ChecklistItem {
  id: string;
  title: string;
  subtitle: string;
  completed: boolean;
  route?: string;
  actionKey?: string;
  icon: string;
}

export interface UserJourneyInfo {
  state: UserJourneyState;
  isNewUser: boolean;
  isReturningUser: boolean;
  isActiveUser: boolean;
  hasTrips: boolean;
  hasExpenses: boolean;
  hasSettlements: boolean;
  joinedTrip: ITrip | null;
  createdTrip: ITrip | null;
  checklist: ChecklistItem[];
  completedCount: number;
  totalChecklistCount: number;
  progressPercent: number;
  dismissOnboarding: () => void;
  resetOnboarding: () => void;
}

function readBoolPref(key: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(key) === 'true';
  } catch {
    return false;
  }
}

function writeBoolPref(key: string, value: boolean | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (value === null) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, String(value));
    }
  } catch {
    // ignore storage errors
  }
}

const emptySubscribe = () => () => {};

export function useUserJourneyState(): UserJourneyInfo {
  const { user } = useAuth();
  const { data: dashboardData } = useDashboard({
    sections: 'balances,trips,analytics,actions',
  });
  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const [localDismissed, setLocalDismissed] = useState<boolean | null>(null);
  const dismissedOverride =
    localDismissed ?? (isHydrated ? readBoolPref('dismiss_onboarding') : false);

  const dismissOnboarding = useCallback(() => {
    writeBoolPref('dismiss_onboarding', true);
    setLocalDismissed(true);
  }, []);

  const resetOnboarding = useCallback(() => {
    writeBoolPref('dismiss_onboarding', null);
    setLocalDismissed(false);
  }, []);

  return useMemo(() => {
    const trips: ITrip[] = [
      ...(dashboardData?.activeTrips || []),
      ...(dashboardData?.recentlyCompleted || []),
    ];

    const recentExpenses = dashboardData?.recentExpenses || [];
    const pendingSettlements = dashboardData?.pendingSettlements || [];
    const totalTripsCount = Math.max(
      trips.length,
      Number(
        dashboardData?.stats?.totalTripsCount ||
          dashboardData?.quickStats?.totalTrips ||
          0,
      ),
    );
    const totalUserExpenses = Math.max(
      Number(user?.stats?.totalExpenses || 0),
      Number(dashboardData?.quickStats?.totalExpenses || 0),
      recentExpenses.length,
    );

    const hasTripSpend =
      Number(
        dashboardData?.stats?.totalSpent ||
          dashboardData?.quickStats?.totalSpent ||
          0,
      ) > 0 ||
      trips.some(
        (t) =>
          Number(
            (t as ITrip & { totalSpent?: number }).totalSpent ||
              t.totalSpentBase ||
              t.spentBase ||
              0,
          ) > 0 || Number(t.expenseCount || 0) > 0,
      );
    const hasActiveBalances =
      dashboardData?.balances?.byCurrency?.some((group) => group.totalOwed > 0 || group.totalLent > 0) ||
      Number(dashboardData?.balances?.totalOwed || 0) > 0 ||
      Number(dashboardData?.balances?.totalLent || 0) > 0 ||
      Math.abs(Number(dashboardData?.balances?.netBalance || 0)) > 0 ||
      Number(dashboardData?.stats?.pendingSettlementsCount || 0) > 0;

    const hasTrips = totalTripsCount > 0;
    const hasExpenses = totalUserExpenses > 0 || hasTripSpend;
    const hasSettlements =
      (user?.stats?.totalSettled || 0) > 0 ||
      pendingSettlements.length > 0 ||
      hasActiveBalances;

    const newestTrip = trips[0] ?? null;
    const userId = user?._id || user?.firebaseUid;
    const createdById =
      typeof newestTrip?.createdBy === 'string'
        ? newestTrip.createdBy
        : (newestTrip?.createdBy as { _id?: string } | undefined)?._id;
    const isNewestTripOwner = newestTrip
      ? String(createdById || '') === String(userId) || !newestTrip.createdBy
      : false;

    let state: UserJourneyState = 'NEW_USER';
    if (!hasTrips && !hasExpenses) {
      state = 'NEW_USER';
    } else if (hasTrips && !hasExpenses) {
      state = isNewestTripOwner
        ? 'NEW_USER_CREATED_TRIP'
        : 'NEW_USER_JOINED_TRIP';
    } else if (
      hasTrips &&
      hasExpenses &&
      (totalTripsCount > 1 || totalUserExpenses >= 2 || hasSettlements)
    ) {
      state = 'ACTIVE_USER';
    } else if (hasTrips && hasExpenses) {
      state = 'RETURNING_USER';
    }

    const hasInvitedFriends =
      (user?.friendIds && user.friendIds.length > 0) ||
      trips.some((t) => (t.members?.length || 0) > 1) ||
      readBoolPref('crew_invited');

    const hasCheckedBalances =
      readBoolPref('balances_checked') || hasSettlements;

    const checklistTripRoute = newestTrip?._id
      ? `/trips/${newestTrip._id}`
      : '/trips/create';

    const checklist: ChecklistItem[] = [
      {
        id: 'account_created',
        title: 'Create your account',
        subtitle: 'Account verified and ready to split',
        completed: true,
        icon: 'circle-check',
      },
      {
        id: 'create_or_join_trip',
        title: 'Create or join your first trip',
        subtitle: 'Keep your crew and shared costs in one place',
        completed: hasTrips,
        route: hasTrips ? checklistTripRoute : '/trips/create',
        icon: 'map-pin',
      },
      {
        id: 'invite_crew',
        title: 'Invite your travel crew',
        subtitle: 'Share your 8-character trip invite code',
        completed: Boolean(hasInvitedFriends),
        route: checklistTripRoute,
        icon: 'users',
      },
      {
        id: 'add_first_expense',
        title: 'Add your first expense',
        subtitle: 'Split dinner, hotels, or gas in seconds',
        completed: hasExpenses,
        route: checklistTripRoute,
        icon: 'receipt',
      },
      {
        id: 'check_balances',
        title: 'Check who owes whom',
        subtitle: 'See smart simplified debt balances',
        completed: Boolean(hasCheckedBalances),
        route: '/settlements',
        icon: 'arrow-left-right',
      },
    ];

    const completedCount = checklist.filter((item) => item.completed).length;
    const totalChecklistCount = checklist.length;
    const progressPercent = Math.round(
      (completedCount / totalChecklistCount) * 100,
    );

    const isNewUser =
      !dismissedOverride &&
      !hasExpenses &&
      (!hasTrips ||
        (!hasInvitedFriends && state === 'NEW_USER_CREATED_TRIP') ||
        state === 'NEW_USER_JOINED_TRIP');

    const isReturningUser = state === 'RETURNING_USER';
    const isActiveUser = state === 'ACTIVE_USER' || (!isNewUser && hasTrips);

    return {
      state,
      isNewUser,
      isReturningUser,
      isActiveUser,
      hasTrips,
      hasExpenses,
      hasSettlements,
      joinedTrip: state === 'NEW_USER_JOINED_TRIP' ? newestTrip : null,
      createdTrip: state === 'NEW_USER_CREATED_TRIP' ? newestTrip : null,
      checklist,
      completedCount,
      totalChecklistCount,
      progressPercent,
      dismissOnboarding,
      resetOnboarding,
    };
  }, [
    user,
    dashboardData,
    dismissedOverride,
    dismissOnboarding,
    resetOnboarding,
  ]);
}
