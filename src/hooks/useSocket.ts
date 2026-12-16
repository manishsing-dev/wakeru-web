import { useCallback, useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/features/auth/AuthContext';

const LIVE_FEED_COOLDOWN_MS = 2_000;

/**
 * Web real-time synchronization adapter.
 * Raw JWTs remain HttpOnly in Next.js BFF cookies and are never exposed to client JS
 * for direct Socket.IO handshake, so this hook maintains live freshness through
 * visibility-aware React Query invalidation and coalesced periodic background polling.
 */
export function useSocket() {
  const { isAuthenticated, isInitialized } = useAuth();
  const queryClient = useQueryClient();
  const lastRefreshAtRef = useRef<number>(0);

  useEffect(() => {
    if (!isInitialized || !isAuthenticated || typeof window === 'undefined') return;

    const triggerLiveInvalidation = () => {
      if (document.visibilityState !== 'visible' || !navigator.onLine) return;
      const now = Date.now();
      if (now - lastRefreshAtRef.current < LIVE_FEED_COOLDOWN_MS) {
        return;
      }
      lastRefreshAtRef.current = now;
      const liveKeys = new Set(['notifications', 'settlements', 'ledger', 'dashboard', 'trips', 'expenses']);
      void queryClient.invalidateQueries(
        { predicate: query => liveKeys.has(String(query.queryKey[0])), refetchType: 'active' },
        { cancelRefetch: false },
      );
    };

    const refreshLiveFeeds = () => {
      if (document.visibilityState === 'visible') {
        triggerLiveInvalidation();
      }
    };

    const handleOnline = () => {
      triggerLiveInvalidation();
    };

    document.addEventListener('visibilitychange', refreshLiveFeeds);
    window.addEventListener('online', handleOnline);
    const interval = window.setInterval(refreshLiveFeeds, 20_000);

    return () => {
      document.removeEventListener('visibilitychange', refreshLiveFeeds);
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

  // BFF keeps JWTs HttpOnly, so live updates run via visibility-aware React Query polling
  // rather than a direct client Socket.IO handshake.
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
