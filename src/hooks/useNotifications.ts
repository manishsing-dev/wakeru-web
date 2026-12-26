import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  notificationsApi,
  type NotificationItem,
} from '@/api/notifications';
import { useAuth } from '@/features/auth/AuthContext';
import { queryKeys } from './queryKeys';
import { showToast } from '@/stores/toast.store';
import { getActiveQueryScope } from '@/lib/queryScope';
import { applyClaimWithdrawals, knownClaimWithdrawals, sameClaimScope } from '@/lib/settlementClaimNotifications';

interface NotificationsListPayload {
  notifications: NotificationItem[];
  unreadCount?: number;
  pagination?: {
    total?: number;
    page: number;
    limit: number;
    pages?: number;
    hasMore?: boolean;
  };
}

function patchNotificationListCache(
  old: unknown,
  updater: (items: NotificationItem[]) => NotificationItem[],
): unknown {
  if (!old) return old;
  if (Array.isArray(old)) {
    return updater(old as NotificationItem[]);
  }
  if (typeof old === 'object' && 'notifications' in old) {
    const obj = old as NotificationsListPayload;
    if (Array.isArray(obj.notifications)) {
      return {
        ...obj,
        notifications: updater(obj.notifications),
      };
    }
  }
  return old;
}

export function useNotifications(
  filters?: {
    page?: number;
    limit?: number;
    unreadOnly?: boolean;
    type?: string;
  },
  options?: { refetchInterval?: number | false },
) {
  const { isAuthenticated, isInitialized } = useAuth();
  const queryClient = useQueryClient();

  return useQuery({
    queryKey: queryKeys.notifications.all(filters),
    enabled: isInitialized && isAuthenticated,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: true,
    refetchInterval: options?.refetchInterval ?? false,
    retry: false,
    queryFn: async (): Promise<NotificationsListPayload> => {
      const scope=getActiveQueryScope();
      const response = await notificationsApi.getNotifications(filters);
      const raw: NotificationsListPayload = response.data || {
        notifications: [],
        pagination: { total: 0, page: 1, limit: 20, pages: 1 },
      };
      const {payload}=applyClaimWithdrawals(raw,knownClaimWithdrawals(queryClient,scope));
      // Keep the header bell badge and Notifications page counter in lockstep (WAK-26)
      if (
        sameClaimScope(scope,getActiveQueryScope()) &&
        !filters?.unreadOnly &&
        !filters?.type &&
        typeof payload.unreadCount === 'number'
      ) {
        queryClient.setQueryData(
          queryKeys.notifications.unreadCount,
          payload.unreadCount,
        );
      }
      return payload;
    },
  });
}

export function useUnreadCount() {
  const { isAuthenticated, isInitialized } = useAuth();

  return useQuery({
    queryKey: queryKeys.notifications.unreadCount,
    enabled: isInitialized && isAuthenticated,
    queryFn: async () => {
      try {
        const response = await notificationsApi.getUnreadCount();
        return response.data?.unreadCount ?? 0;
      } catch {
        return 0;
      }
    },
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: true,
    retry: false,
  });
}

export function useMarkAsRead() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (notificationId: string) => {
      return notificationsApi.markAsRead(notificationId);
    },
    onMutate: async (notificationId: string) => {
      await queryClient.cancelQueries({ queryKey: ['notifications'] });
      const previousData = queryClient.getQueryData(
        queryKeys.notifications.all(),
      );

      let wasUnread = false;

      queryClient.setQueriesData(
        { queryKey: ['notifications', 'list'] },
        (old: unknown) =>
          patchNotificationListCache(old, (list) =>
            list.map((n) => {
              if (n._id === notificationId || n.id === notificationId) {
                if (!n.isRead) wasUnread = true;
                return { ...n, isRead: true, read: true };
              }
              return n;
            }),
          ),
      );

      if (wasUnread) {
        queryClient.setQueryData(
          queryKeys.notifications.unreadCount,
          (prev: unknown) => {
            const count =
              typeof prev === 'number'
                ? prev
                : typeof prev === 'object' &&
                    prev !== null &&
                    'unreadCount' in prev
                  ? Number((prev as { unreadCount?: number }).unreadCount ?? 1)
                  : 1;
            return Math.max(0, count - 1);
          },
        );
      }

      return { previousData };
    },
    onError: (_err, _id, context) => {
      if (context?.previousData) {
        queryClient.setQueryData(
          queryKeys.notifications.all(),
          context.previousData,
        );
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useMarkAllAsRead() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      return notificationsApi.markAllAsRead();
    },
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: ['notifications'] });
      const previousData = queryClient.getQueryData(
        queryKeys.notifications.all(),
      );

      queryClient.setQueriesData(
        { queryKey: ['notifications', 'list'] },
        (old: unknown) =>
          patchNotificationListCache(old, (list) =>
            list.map((n) => ({ ...n, isRead: true, read: true })),
          ),
      );

      queryClient.setQueryData(queryKeys.notifications.unreadCount, 0);
      return { previousData };
    },
    onSuccess: () => {
      showToast.success('Done', 'All notifications marked as read.');
    },
    onError: (err, _vars, context) => {
      showToast.fromError(err, 'Failed to mark all as read');
      if (context?.previousData) {
        queryClient.setQueryData(
          queryKeys.notifications.all(),
          context.previousData,
        );
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useDeleteNotification() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (notificationId: string) => {
      return notificationsApi.deleteNotification(notificationId);
    },
    onMutate: async (notificationId: string) => {
      await queryClient.cancelQueries({ queryKey: ['notifications'] });
      const previousData = queryClient.getQueryData(
        queryKeys.notifications.all(),
      );

      queryClient.setQueriesData(
        { queryKey: ['notifications', 'list'] },
        (old: unknown) =>
          patchNotificationListCache(old, (list) =>
            list.filter(
              (n) => n._id !== notificationId && n.id !== notificationId,
            ),
          ),
      );

      return { previousData };
    },
    onSuccess: () => {
      showToast.info('Notification removed');
    },
    onError: (err, _id, context) => {
      showToast.fromError(err, 'Failed to delete notification');
      if (context?.previousData) {
        queryClient.setQueryData(
          queryKeys.notifications.all(),
          context.previousData,
        );
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useClearAllNotifications() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      return notificationsApi.clearAll();
    },
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: ['notifications'] });
      const previousData = queryClient.getQueryData(
        queryKeys.notifications.all(),
      );

      queryClient.setQueriesData(
        { queryKey: ['notifications', 'list'] },
        () => ({
          notifications: [],
          pagination: {
            total: 0,
            page: 1,
            limit: 20,
            pages: 0,
            hasMore: false,
          },
          unreadCount: 0,
        }),
      );

      queryClient.setQueryData(queryKeys.notifications.unreadCount, 0);
      queryClient.setQueryData(queryKeys.notifications.stats, {
        total: 0,
        unread: 0,
        read: 0,
      });

      return { previousData };
    },
    onSuccess: () => {
      showToast.success('Feed Cleared', 'All notifications have been removed.');
    },
    onError: (err, _variables, context) => {
      showToast.fromError(err, 'Failed to clear notifications');
      if (context?.previousData) {
        queryClient.setQueryData(
          queryKeys.notifications.all(),
          context.previousData,
        );
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useDeleteNotifications() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => notificationsApi.deleteAll(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useNotificationStats() {
  const { isAuthenticated, isInitialized } = useAuth();

  return useQuery({
    queryKey: queryKeys.notifications.stats,
    enabled: isInitialized && isAuthenticated,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    retry: false,
    queryFn: async () => {
      const response = await notificationsApi.getNotificationStats();
      const raw = response.data as
        | { stats?: unknown }
        | Array<{ total?: number; unread?: number }>
        | Record<string, unknown>
        | undefined;
      if (!raw) return null;
      const candidate =
        typeof raw === 'object' && !Array.isArray(raw) && 'stats' in raw && raw.stats
          ? raw.stats
          : raw;
      if (Array.isArray(candidate)) {
        return candidate.reduce<{ total: number; unread: number }>(
          (acc, entry) => ({
            total: acc.total + Number((entry as { total?: number })?.total || 0),
            unread: acc.unread + Number((entry as { unread?: number })?.unread || 0),
          }),
          { total: 0, unread: 0 },
        );
      }
      return candidate as Record<string, unknown>;
    },
  });
}

export function useMarkAsReadByType() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (type: string) => {
      return notificationsApi.markAsReadByType(type);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useDeleteOldNotifications() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (days?: number) => {
      return notificationsApi.deleteOld(days ?? 30);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}
