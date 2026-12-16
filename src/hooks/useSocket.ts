import { useCallback, useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/features/auth/AuthContext';
import { queryKeys } from './queryKeys';

/**
 * Web real-time synchronization adapter.
 * Raw JWTs remain HttpOnly in Next.js BFF cookies and are never exposed to client JS
 * for direct Socket.IO handshake, so this hook maintains live freshness through
 * visibility-aware React Query invalidation and periodic background polling.
 */
export function useSocket() {
  const { isAuthenticated, isInitialized } = useAuth();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!isInitialized || !isAuthenticated || typeof window === 'undefined') return;

    const refreshLiveFeeds = () => {
      if (document.visibilityState === 'visible') {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.notifications.unreadCount,
        });
        void queryClient.invalidateQueries({ queryKey: ['notifications'] });
        void queryClient.invalidateQueries({ queryKey: ['settlements'] });
        void queryClient.invalidateQueries({ queryKey: ['ledger'] });
        void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
        void queryClient.invalidateQueries({ queryKey: ['trips'] });
      }
    };

    const handleOnline = () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      void queryClient.invalidateQueries({ queryKey: ['settlements'] });
      void queryClient.invalidateQueries({ queryKey: ['ledger'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['trips'] });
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
