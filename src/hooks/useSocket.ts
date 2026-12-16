import { useCallback, useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/features/auth/AuthContext';

const LIVE_FEED_COOLDOWN_MS = 30_000;
const LIVE_FEED_POLL_INTERVAL_MS = 60_000;
const LIVE_FEED_COALESCE_MS = 150;

const LIVE_TOP_KEYS = new Set([
  'notifications',
  'invitations',
  'admin-join-requests',
  'settlements',
  'ledger',
  'dashboard',
  'trips',
  'expenses',
]);

/**
 * Web real-time synchronization adapter.
 * Coalesces visibility/online bursts and refetches only active queries whose
 * domain staleTime has elapsed—so returning to a still-fresh browser tab
 * causes zero redundant API calls while stale feeds stay current.
 */
export function useSocket() {
  const { isAuthenticated, isInitialized } = useAuth();
  const queryClient = useQueryClient();
  const lastRefreshAtRef = useRef<number>(0);
  const coalesceTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isInitialized || !isAuthenticated || typeof window === 'undefined') return;

    const triggerLiveRefresh = (forceReconnect = false) => {
      if (document.visibilityState !== 'visible' || !navigator.onLine) return;
      const now = Date.now();
      if (!forceReconnect && now - lastRefreshAtRef.current < LIVE_FEED_COOLDOWN_MS) {
        return;
      }
      if (coalesceTimerRef.current) {
        window.clearTimeout(coalesceTimerRef.current);
      }
      coalesceTimerRef.current = window.setTimeout(() => {
        coalesceTimerRef.current = null;
        if (document.visibilityState !== 'visible' || !navigator.onLine) return;
        lastRefreshAtRef.current = Date.now();
        void queryClient.refetchQueries(
          {
            predicate: (query) =>
              LIVE_TOP_KEYS.has(String(query.queryKey[0])) && query.isStale(),
            type: 'active',
          },
          { cancelRefetch: false },
        );
      }, LIVE_FEED_COALESCE_MS);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        triggerLiveRefresh(false);
      }
    };

    const handleOnline = () => {
      triggerLiveRefresh(true);
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', handleOnline);
    const interval = window.setInterval(
      () => triggerLiveRefresh(false),
      LIVE_FEED_POLL_INTERVAL_MS,
    );

    return () => {
      if (coalesceTimerRef.current) {
        window.clearTimeout(coalesceTimerRef.current);
        coalesceTimerRef.current = null;
      }
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', handleOnline);
      window.clearInterval(interval);
    };
  }, [isAuthenticated, isInitialized, queryClient]);

  const joinTrip = useCallback((_tripId: string) => {
    void _tripId;
  }, []);

  const leaveTrip = useCallback((_tripId: string) => {
    void _tripId;
  }, []);

  const isPolling = isInitialized && isAuthenticated;

  return {
    socket: null,
    isConnected: false,
    isPolling,
    transport: 'polling' as const,
    joinTrip,
    leaveTrip,
  };
}
