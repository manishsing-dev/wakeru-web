import type { DashboardPendingAction } from '@/api/dashboard';

export type SettlementTabType = 'pending' | 'receivable' | 'payable' | 'settled';

/**
 * Resolves the canonical destination URL for a Dashboard action alert,
 * preserving filter and tab parameters so landing views show matching records.
 */
export function getDashboardActionRoute(action: DashboardPendingAction): string {
  switch (action.actionType) {
    case 'view_analytics':
      return '/analytics';
    case 'view_you_owe':
      return '/settlements?tab=payable';
    case 'view_settlements': {
      const requestedTab = action.actionData?.tab;
      if (requestedTab === 'payable' || requestedTab === 'receivable' || requestedTab === 'pending') {
        return `/settlements?tab=${requestedTab}`;
      }
      return '/settlements?tab=pending';
    }
    case 'view_friend_requests':
      return '/friends';
    case 'view_invitations':
      return '/invitations';
    case 'view_trips': {
      const filter = action.actionData?.filter;
      if (filter === 'ending-soon') {
        return '/trips?filter=ending-soon';
      }
      return '/trips?filter=ending-soon';
    }
    case 'view_bills':
    case 'view_goals':
      return '/finance';
    default:
      return '/settlements?tab=pending';
  }
}

export function normalizeSettlementTab(raw?: string | null): SettlementTabType | null {
  if (raw === 'pending' || raw === 'receivable' || raw === 'payable' || raw === 'settled') {
    return raw;
  }
  return null;
}

/**
 * Avoids defaulting to an empty `To Receive (0)` tab when only payables are pending.
 */
export function resolveEffectiveSettlementTab(params: {
  explicitTab?: string | null;
  receivableCount: number;
  payableCount: number;
}): SettlementTabType {
  const normalized = normalizeSettlementTab(params.explicitTab);
  if (normalized) return normalized;
  if (params.receivableCount > 0 && params.payableCount > 0) return 'pending';
  if (params.receivableCount === 0 && params.payableCount > 0) return 'payable';
  return 'receivable';
}

export interface EndingSoonTripCandidate {
  status?: string | null;
  isArchived?: boolean | null;
  endDate?: string | Date | null;
}

/**
 * Uses the same active/planning eligibility and 0..3 day end-date window as
 * `dashboardService._buildPendingActions` (`Trip Ending Soon`).
 */
export function isTripEndingSoon(
  trip: EndingSoonTripCandidate,
  nowMs: number = Date.now(),
): boolean {
  if (trip.isArchived) return false;
  const status = (trip.status || '').toLowerCase();
  if (status !== 'active' && status !== 'planning') return false;
  if (!trip.endDate) return false;
  const endMs = new Date(trip.endDate).getTime();
  if (!Number.isFinite(endMs)) return false;
  const daysLeft = Math.ceil((endMs - nowMs) / 86_400_000);
  return daysLeft >= 0 && daysLeft <= 3;
}
