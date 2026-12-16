import { useCallback, useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/features/auth/AuthContext';
import { queryKeys } from './queryKeys';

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

    const triggerLiveInvalidation = (force = false) => {
      const now = Date.now();
      if (!force && now - lastRefreshAtRef.current < LIVE_FEED_COOLDOWN_MS) {
        return;
      }
      lastRefreshAtRef.current = now;
      void queryClient.invalidateQueries({
        queryKey: queryKeys.notifications.unreadCount,
      });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      void queryClient.invalidateQueries({ queryKey: ['settlements'] });
      void queryClient.invalidateQueries({ queryKey: ['ledger'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['trips'] });
    };

    const refreshLiveFeeds = () => {
      if (document.visibilityState === 'visible') {
        triggerLiveInvalidation(false);
      }
    };

    const handleOnline = () => {
      triggerLiveInvalidation(true);
    };

    document.addEventListener('visibilitychange', refreshLiveFeeds);
    window.addEventListener('focus', refreshLiveFeeds);
    window.addEventListener('online', handleOnline);
    const interval = window.setInterval(refreshLiveFeeds, 20_000);

    return () => {
      document.removeEventListener('visibilitychange', refreshLiveFeeds);
      window.removeEventListener('focus', refreshLiveFeeds);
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
