'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { formatShortDate } from '@/lib/formatters';
import { friendsApi } from '@/api/friends';
import { invitationsApi } from '@/api/invitations';
import { joinRequestsApi } from '@/api/joinRequests';
import type { NotificationItem } from '@/api/notifications';
import { settlementsApi } from '@/api/settlements';
import { queryKeys } from '@/hooks/queryKeys';
import { isModernClaimId } from '@/lib/settlementClaimReview';
import {
  useAcceptFriendRequest,
  useDeclineFriendRequest,
} from '@/hooks/useFriends';
import {
  useAcceptInvitation,
  useDeclineInvitation,
} from '@/hooks/useInvitations';
import {
  useClearAllNotifications,
  useDeleteNotification,
  useDeleteNotifications,
  useDeleteOldNotifications,
  useMarkAllAsRead,
  useMarkAsRead,
  useMarkAsReadByType,
  useNotificationStats,
  useNotifications,
} from '@/hooks/useNotifications';
import { showConfirmDialog } from '@/stores/dialog.store';
import { showToast } from '@/stores/toast.store';
import { AppIcon, type AppIconName } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import {
  EmptyState,
  RetryErrorState,
  Skeleton,
} from '@/design-system/components/Feedback';
import { GlassCard } from '@/design-system/components/GlassCard';
import { ScrollableTabs } from '@/design-system/components/SegmentedControl';
import { Typography } from '@/design-system/components/Typography';

type FilterType = 'ALL' | 'UNREAD' | 'ACTIONABLE' | 'FINANCE' | 'TRIPS';

const TYPE_ICONS: Record<string, AppIconName> = {
  EXPENSE_ADDED: 'credit-card',
  EXPENSE_UPDATED: 'edit',
  EXPENSE_DELETED: 'trash-2',
  EXPENSE_SPLIT_PAID: 'check-circle',
  SETTLEMENT_REQUEST: 'send',
  SETTLEMENT_COMPLETED: 'check-circle',
  SETTLEMENT_DISPUTED: 'circle-alert',
  SETTLEMENT_CALCULATED: 'pie-chart',
  PAYMENT_REMINDER: 'bell',
  TRIP_FULLY_SETTLED: 'award',
  TRIP_INVITATION: 'mail',
  TRIP_INVITATION_ACCEPTED: 'check',
  TRIP_INVITATION_DECLINED: 'x',
  TRIP_JOIN_REQUEST: 'user-plus',
  TRIP_JOIN_APPROVED: 'check-circle',
  TRIP_JOINED: 'user-check',
  FRIEND_REQUEST: 'user-plus',
  FRIEND_ACCEPTED: 'user-check',
  FRIEND_DECLINED: 'x',
  TRIP_FRIEND_INVITE: 'users',
  TRIP_INVITE: 'users',
  PAYMENT_REVERSED: 'refresh-cw',
  SETTLEMENT_REVERTED: 'refresh-cw',
  BUDGET_WARNING: 'triangle-alert',
  BUDGET_EXCEEDED: 'circle-alert',
  BUDGET_ALERT: 'bell',
  ACHIEVEMENT_UNLOCKED: 'star',
};

function normalizeNotificationActionUrl(rawUrl?: string): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed.startsWith('/')) return null;

  const settleMatch = trimmed.match(/^\/trips\/([^/]+)\/settle(?:\/.*)?$/);
  if (settleMatch?.[1]) {
    return `/settlements/${settleMatch[1]}`;
  }

  const expenseMatch = trimmed.match(/^\/trips\/[^/]+\/expenses\/([^/]+)$/);
  if (expenseMatch?.[1]) {
    return `/expenses/${expenseMatch[1]}`;
  }

  return trimmed;
}
function getCategoryName(type: string): 'Finance' | 'Trip' | 'General' {
  if (
    type.includes('EXPENSE') ||
    type.includes('SETTLEMENT') ||
    type.includes('PAYMENT') ||
    type.includes('BUDGET')
  ) {
    return 'Finance';
  }
  if (
    type.includes('TRIP') ||
    type.includes('STOP') ||
    type.includes('FRIEND')
  ) {
    return 'Trip';
  }
  return 'General';
}

function formatNotifTime(dateStr: string): string {
  try {
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return '';
    const now = new Date();
    if (d.toDateString() === now.toDateString()) {
      return d.toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
      });
    }
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
    return formatShortDate(dateStr);
  } catch {
    return '';
  }
}

export function NotificationsClient() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [activeFilter, setActiveFilter] = useState<FilterType>('ALL');
  const [actionInProgressId, setActionInProgressId] = useState<string | null>(null);

  const { data, isLoading, isError, error, refetch, isFetching } =
    useNotifications({ limit: 50 }, { refetchInterval: 8_000 });
  const { data: statsData } = useNotificationStats();
  const { mutate: markAsRead } = useMarkAsRead();
  const { mutate: markAllAsRead, isPending: isMarkingAllRead } = useMarkAllAsRead();
  const { mutate: markAsReadByType, isPending: isMarkingByType } =
    useMarkAsReadByType();
  const { mutate: deleteNotification } = useDeleteNotification();
  const { mutate: clearAllNotifications, isPending: isClearingAll } =
    useClearAllNotifications();
  const { mutate: deleteAllNotificationsRoot } = useDeleteNotifications();
  const { mutate: deleteOldNotifications, isPending: isDeletingOld } =
    useDeleteOldNotifications();
  const { mutate: acceptInvitation } = useAcceptInvitation();
  const { mutate: declineInvitation } = useDeclineInvitation();
  const { mutate: acceptFriendRequest } = useAcceptFriendRequest();
  const { mutate: declineFriendRequest } = useDeclineFriendRequest();

  const notifications = useMemo(() => data?.notifications ?? [], [data]);
  const unreadCount = data?.unreadCount ?? 0;

  const isActionableItem = (item: NotificationItem): boolean => {
    const claimStatus = String(
      (item.data as Record<string, unknown> | undefined)?.claimStatus || '',
    ).toLowerCase();
    if (
      claimStatus === 'confirmed' ||
      claimStatus === 'withdrawn' ||
      claimStatus === 'rejected' ||
      claimStatus === 'superseded' ||
      claimStatus === 'disputed'
    ) {
      return false;
    }
    if (item.isActionable === false) return false;
    const buttons = item.actionButtons;
    const hasButtons = Boolean(Array.isArray(buttons) && buttons.length > 0);
    if (item.type === 'SETTLEMENT_REQUEST' || item.type === 'PAYMENT_REMINDER') {
      return Boolean(item.isActionable) && hasButtons;
    }
    const actionableTypes = [
      'TRIP_INVITATION',
      'TRIP_JOIN_REQUEST',
      'FRIEND_REQUEST',
      'TRIP_FRIEND_INVITE',
      'TRIP_INVITE',
    ];
    if (item.isActionable === true) {
      return hasButtons || actionableTypes.includes(item.type);
    }
    if (item.isRead) return false;
    return hasButtons || actionableTypes.includes(item.type);
  };

  const resolveNotificationLocally = (
    notificationId: string,
    shouldMarkRead: boolean,
    claimStatusUpdate?: string,
  ) => {
    let wasUnread = false;
    queryClient.setQueriesData(
      { queryKey: ['notifications', 'list'] },
      (old: unknown) => {
        if (!old || typeof old !== 'object') return old;
        const patchList = (list: NotificationItem[]) =>
          list.map((n) => {
            if (n._id === notificationId || n.id === notificationId) {
              if (!n.isRead) wasUnread = true;
              return {
                ...n,
                isRead: true,
                read: true,
                isActionable: false,
                actionButtons: [],
                data: {
                  ...(n.data || {}),
                  ...(claimStatusUpdate ? { claimStatus: claimStatusUpdate } : {}),
                },
              };
            }
            return n;
          });
        if (Array.isArray(old)) return patchList(old as NotificationItem[]);
        if (
          'notifications' in old &&
          Array.isArray((old as { notifications?: NotificationItem[] }).notifications)
        ) {
          const typed = old as { notifications: NotificationItem[]; unreadCount?: number };
          const patched = patchList(typed.notifications);
          return {
            ...typed,
            notifications: patched,
            ...(wasUnread && typeof typed.unreadCount === 'number'
              ? { unreadCount: Math.max(0, typed.unreadCount - 1) }
              : {}),
          };
        }
        return old;
      },
    );

    if (wasUnread) {
      queryClient.setQueryData(
        queryKeys.notifications.unreadCount,
        (prev: unknown) => {
          const count =
            typeof prev === 'number'
              ? prev
              : typeof prev === 'object' && prev !== null && 'unreadCount' in prev
                ? Number((prev as { unreadCount?: number }).unreadCount ?? 1)
                : 1;
          return Math.max(0, count - 1);
        },
      );
    }

    if (shouldMarkRead) markAsRead(notificationId);
    void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    void queryClient.invalidateQueries({ queryKey: ['friends'] });
    void queryClient.invalidateQueries({ queryKey: ['settlements'] });
    void queryClient.invalidateQueries({ queryKey: ['ledger'] });
    void queryClient.invalidateQueries({ queryKey: ['trips'] });
  };

  const isAlreadyHandledError = (err: unknown): boolean => {
    const status = (err as { response?: { status?: number }; status?: number })?.response?.status
      ?? (err as { status?: number })?.status;
    return status === 400 || status === 404 || status === 409;
  };

  const actionableCount = useMemo(
    () => notifications.filter(isActionableItem).length,
    [notifications],
  );

  const filtered = useMemo(() => {
    return notifications.filter((item) => {
      if (activeFilter === 'UNREAD') return !item.isRead;
      if (activeFilter === 'ACTIONABLE') return isActionableItem(item);
      if (activeFilter === 'FINANCE') return getCategoryName(item.type) === 'Finance';
      if (activeFilter === 'TRIPS') return getCategoryName(item.type) === 'Trip';
      return true;
    });
  }, [notifications, activeFilter]);

  const filterTabs = useMemo(
    () => [
      { key: 'ALL' as const, label: 'All', count: notifications.length },
      { key: 'UNREAD' as const, label: 'Unread', count: unreadCount },
      { key: 'ACTIONABLE' as const, label: 'Actionable', count: actionableCount },
      { key: 'FINANCE' as const, label: 'Finance' },
      { key: 'TRIPS' as const, label: 'Trips' },
    ],
    [notifications.length, unreadCount, actionableCount],
  );

  const resolveInvitationId = async (tripId: string): Promise<string | null> => {
    try {
      const response = await invitationsApi.getPending();
      const pending = response.data?.invitations ?? [];
      const match = pending.find((inv) => {
        const id =
          typeof inv.tripId === 'string'
            ? inv.tripId
            : inv.tripId?._id || '';
        return id === tripId && inv.status === 'pending';
      });
      return match?._id || null;
    } catch {
      return null;
    }
  };

  const handleAction = async (
    item: NotificationItem,
    action: string,
    buttonValue?: string,
  ) => {
    const payload = (item.data || {}) as Record<string, string | undefined>;
    const invitationId = payload.invitationId;
    const requestId = payload.requestId;
    const tripId = payload.tripId;
    const transactionId =
      payload.transactionId ||
      (action === 'confirm_payment' ||
      action === 'reject_payment' ||
      action === 'mark_paid'
        ? buttonValue
        : undefined);
    const inviterUid =
      payload.inviterUid || payload.invitedBy || payload.fromUserId;

    const normalizedAction = action.toLowerCase();
    const normalizedValue = (buttonValue || '').toLowerCase();
    const isAccept =
      [
        'accept',
        'accept_invitation',
        'accept_friend',
        'approve',
        'approve_join',
      ].includes(normalizedAction) || normalizedValue === 'going';
    const isDecline =
      [
        'decline',
        'decline_invitation',
        'decline_friend',
        'reject',
        'reject_join',
      ].includes(normalizedAction) || normalizedValue === 'declined';

    setActionInProgressId(item._id);
    const done = () => setActionInProgressId(null);

    if (normalizedAction === 'create_trip') {
      if (!item.isRead) markAsRead(item._id);
      done();
      router.push('/trips/create');
      return;
    }

    if (normalizedAction === 'add_friends') {
      if (!item.isRead) markAsRead(item._id);
      done();
      router.push('/friends');
      return;
    }

    if (normalizedAction === 'open_upi') {
      done();
      router.push(tripId ? `/settlements/${encodeURIComponent(tripId)}${payload.transactionId ? '?reviewTransfer='+encodeURIComponent(payload.transactionId) : ''}` : '/settlements');
      return;
    }

    if (normalizedAction === 'view_settlement') {
      if (!item.isRead) markAsRead(item._id);
      done();
      router.push(tripId ? `/settlements/${tripId}` : '/settlements');
      return;
    }

    if (normalizedAction === 'reject_payment') {
      if (typeof tripId!=='string'||!tripId||typeof payload.transactionId!=='string'||!payload.transactionId||!transactionId||!isModernClaimId(payload.claimId)) {
        showToast.info('Review latest claim','Open the settlement to confirm the current claim identity.');
        done();
        router.push(tripId ? `/settlements/${tripId}` : '/settlements');
        return;
      }
      try {
        await settlementsApi.rejectPayment(
          tripId,
          transactionId,
          'Payment not received',
          payload.claimId,
        );
        resolveNotificationLocally(item._id, !item.isRead, 'rejected');
        showToast.info('Payment Rejected', 'Payer notified to retry transfer.');
      } catch (err) {
        if (isAlreadyHandledError(err)) {
          // A generic conflict does not identify which terminal status won.
          await refetch();
          void queryClient.invalidateQueries({queryKey:['settlements']});
          showToast.info('Review latest claim','The request could not be confirmed current. Review the refreshed notification or settlement.');
        } else {
          showToast.fromError(err, 'Reject Failed');
        }
      } finally {
        done();
      }
      return;
    }

    if (normalizedAction === 'confirm_payment') {
      if (typeof tripId!=='string'||!tripId||typeof payload.transactionId!=='string'||!payload.transactionId||!transactionId||!isModernClaimId(payload.claimId)) {
        showToast.info('Review latest claim','Open the settlement to confirm the current claim identity.');
        done();
        router.push(tripId ? `/settlements/${tripId}` : '/settlements');
        return;
      }
      try {
        await settlementsApi.confirmTransaction(
          tripId,
          transactionId,
          undefined,
          payload.claimId,
        );
        resolveNotificationLocally(item._id, !item.isRead, 'confirmed');
        void queryClient.invalidateQueries({ queryKey: queryKeys.trips.detail(tripId) });
        showToast.success('Payment Confirmed', 'Transfer confirmed and settled.');
      } catch (err) {
        if (isAlreadyHandledError(err)) {
          // A generic conflict does not identify which terminal status won.
          await refetch();
          void queryClient.invalidateQueries({queryKey:['settlements']});
          showToast.info('Review latest claim','The request could not be confirmed current. Review the refreshed notification or settlement.');
        } else {
          showToast.fromError(err, 'Confirmation Failed');
        }
      } finally {
        done();
      }
      return;
    }

    if (normalizedAction === 'mark_paid') {
      // A notice may reference an older balance, version or claim. Open the
      // current authorized transfer for explicit review; never mutate or mark
      // the notice resolved merely because this CTA was clicked.
      done();
      if (tripId && transactionId) {
        showToast.info('Review current payment','Open the transfer and review its current amount before reporting payment.');
      }
      router.push(tripId ? `/settlements/${encodeURIComponent(tripId)}${transactionId ? '?reviewTransfer='+encodeURIComponent(transactionId) : ''}` : '/settlements');
      return;
    }

    if (item.type === 'FRIEND_REQUEST') {
      if (!requestId) {
        resolveNotificationLocally(item._id, !item.isRead);
        showToast.warning('Notice', 'Request ID is missing.');
        done();
        return;
      }
      if (isAccept) {
        acceptFriendRequest(requestId, {
          onSuccess: () => {
            resolveNotificationLocally(item._id, !item.isRead);
            done();
          },
          onError: (err) => {
            if (isAlreadyHandledError(err)) {
              resolveNotificationLocally(item._id, !item.isRead);
            }
            showToast.fromError(err, 'Failed to accept friend request');
            done();
          },
        });
      } else if (isDecline) {
        declineFriendRequest(requestId, {
          onSuccess: () => {
            resolveNotificationLocally(item._id, !item.isRead);
            done();
          },
          onError: (err) => {
            if (isAlreadyHandledError(err)) {
              resolveNotificationLocally(item._id, !item.isRead);
            }
            showToast.fromError(err, 'Failed to decline friend request');
            done();
          },
        });
      } else {
        done();
        router.push('/friends');
      }
      return;
    }

    if (
      item.type === 'TRIP_JOIN_REQUEST' ||
      payload.type === 'join_request'
    ) {
      if (!tripId || !requestId) {
        done();
        router.push('/requests');
        return;
      }
      try {
        if (isAccept) {
          await joinRequestsApi.approve(tripId, requestId);
          showToast.success('Approved', 'Join request approved successfully.');
        } else if (isDecline) {
          await joinRequestsApi.reject(tripId, requestId);
          showToast.info('Declined', 'Join request declined.');
        }
        resolveNotificationLocally(item._id, !item.isRead);
      } catch (err) {
        if (isAlreadyHandledError(err)) {
          resolveNotificationLocally(item._id, !item.isRead);
        }
        showToast.fromError(err, 'Action Failed');
      } finally {
        done();
      }
      return;
    }

    if (
      item.type === 'TRIP_FRIEND_INVITE' ||
      item.type === 'TRIP_INVITE' ||
      normalizedAction === 'trip_interest'
    ) {
      if (!tripId || !inviterUid) {
        done();
        router.push('/friends');
        return;
      }
      const allowedResponses = ['interested', 'going', 'maybe', 'declined'] as const;
      const responseChoice = allowedResponses.includes(
        normalizedValue as (typeof allowedResponses)[number],
      )
        ? (normalizedValue as (typeof allowedResponses)[number])
        : isDecline
          ? 'declined'
          : 'going';
      try {
        await friendsApi.respondToTripInvite({
          tripId,
          response: responseChoice,
          inviterUid,
        });
        resolveNotificationLocally(item._id, !item.isRead);
        void queryClient.invalidateQueries({ queryKey: ['joinRequests'] });
        showToast.success('Response Saved', `Marked as ${responseChoice}.`);
      } catch (err) {
        if (isAlreadyHandledError(err)) {
          resolveNotificationLocally(item._id, !item.isRead);
        }
        showToast.fromError(err, 'Could not respond to trip invite');
      } finally {
        done();
      }
      return;
    }

    if (item.type === 'TRIP_INVITATION') {
      const targetInvitationId =
        invitationId || (tripId ? await resolveInvitationId(tripId) : null);
      if (!targetInvitationId) {
        resolveNotificationLocally(item._id, !item.isRead);
        done();
        router.push('/invitations');
        return;
      }
      if (isAccept) {
        acceptInvitation(targetInvitationId, {
          onSuccess: () => {
            resolveNotificationLocally(item._id, !item.isRead);
            done();
          },
          onError: (err) => {
            if (isAlreadyHandledError(err)) {
              resolveNotificationLocally(item._id, !item.isRead);
            }
            showToast.fromError(err, 'Accept Failed');
            done();
          },
        });
      } else if (isDecline) {
        declineInvitation(targetInvitationId, {
          onSuccess: () => {
            resolveNotificationLocally(item._id, !item.isRead);
            done();
          },
          onError: (err) => {
            if (isAlreadyHandledError(err)) {
              resolveNotificationLocally(item._id, !item.isRead);
            }
            showToast.fromError(err, 'Decline Failed');
            done();
          },
        });
      } else {
        done();
        router.push('/invitations');
      }
      return;
    }

    done();
    const fallbackUrl = normalizeNotificationActionUrl(
      item.actionUrl || payload.actionUrl || payload.url,
    );
    if (fallbackUrl) {
      router.push(fallbackUrl);
    } else if (tripId) {
      router.push(`/trips/${tripId}`);
    }
  };

  const handleNavigateNotification = (item: NotificationItem) => {
    if (!item.isRead) {
      markAsRead(item._id);
    }
    const payload = (item.data || {}) as Record<string, string | undefined>;
    const actionUrl = normalizeNotificationActionUrl(
      item.actionUrl || payload.actionUrl || payload.url,
    );
    if (actionUrl) {
      router.push(actionUrl);
      return;
    }
    if (
      item.type.includes('SETTLEMENT') ||
      item.type.includes('PAYMENT') ||
      (payload.settlementId && payload.tripId)
    ) {
      router.push(payload.tripId ? `/settlements/${payload.tripId}` : '/settlements');
      return;
    }
    if (payload.expenseId) {
      router.push(`/expenses/${payload.expenseId}`);
      return;
    }
    if (payload.bookingId) {
      router.push(`/bookings/${payload.bookingId}`);
      return;
    }
    if (payload.tripId) {
      router.push(`/trips/${payload.tripId}`);
      return;
    }
    if (
      item.type === 'FRIEND_REQUEST' ||
      item.type === 'FRIEND_ACCEPTED' ||
      item.type === 'FRIEND_DECLINED' ||
      item.type === 'TRIP_FRIEND_INVITE' ||
      item.type === 'TRIP_INVITE'
    ) {
      router.push('/friends');
    }
  };

  const handleClearAll = () => {
    showConfirmDialog({
      title: 'Clear All',
      message: 'Delete all notifications from your feed?',
      confirmLabel: 'Clear All',
      destructive: true,
      onConfirm: () => {
        clearAllNotifications(undefined, {
          onError: () => deleteAllNotificationsRoot(),
        });
      },
    });
  };

  const handleMarkFirstTypeRead = () => {
    const firstUnread = filtered.find((item) => !item.isRead && item.type);
    if (!firstUnread) return;
    markAsReadByType(firstUnread.type, {
      onSuccess: () =>
        showToast.success('Marked Read', `Marked ${firstUnread.type} alerts as read.`),
      onError: (err) => showToast.fromError(err, 'Failed to mark type as read'),
    });
  };

  const handleDeleteOld = () => {
    showConfirmDialog({
      title: 'Clean Old Notifications?',
      message: 'Remove notifications older than 30 days to keep your feed tidy?',
      confirmLabel: 'Clean 30d+ Alerts',
      onConfirm: () => {
        deleteOldNotifications(30, {
          onSuccess: () => showToast.success('Cleaned', 'Removed notifications older than 30 days.'),
          onError: (err) => showToast.fromError(err, 'Cleanup failed'),
        });
      },
    });
  };

  const statsTotal = Number(statsData?.total ?? notifications.length);
  const statsUnread =
    typeof data?.unreadCount === 'number'
      ? unreadCount
      : Number(statsData?.unread ?? 0);

  return (
    <div className="w-full min-w-0 space-y-4 lg:flex lg:h-[calc(100dvh-7.5rem)] lg:flex-col lg:overflow-hidden">
      <GlassCard
        variant="medium"
        padding="md"
        pattern="header"
        patternDensity="subtle"
        className="flex shrink-0 flex-wrap items-center justify-between gap-4 rounded-2xl sm:px-5"
      >
        <div className="space-y-1">
          <Typography variant="h1" weight="bold" color="textPrimary">
            Notifications
          </Typography>
          <div className="flex flex-wrap items-center gap-2">
            <Typography variant="bodySm" color="textSecondary">
              {statsUnread > 0
                ? `${statsUnread} unread update${statsUnread === 1 ? '' : 's'}`
                : 'You are all caught up'}
            </Typography>
            <Badge variant="neutral" size="sm" label={`${statsTotal} total`} />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            loading={isFetching}
            onClick={() => {
              void refetch();
              void queryClient.invalidateQueries({
                queryKey: queryKeys.notifications.unreadCount,
              });
              void queryClient.invalidateQueries({
                queryKey: queryKeys.notifications.stats,
              });
            }}
            leftIcon={<AppIcon name="refresh-cw" size={16} />}
          >
            Refresh
          </Button>
          {filtered.some((n) => !n.isRead && n.type) ? (
            <Button
              variant="outline"
              size="sm"
              loading={isMarkingByType}
              onClick={handleMarkFirstTypeRead}
            >
              Mark Group Read
            </Button>
          ) : null}
          {unreadCount > 0 ? (
            <Button
              variant="secondary"
              size="sm"
              loading={isMarkingAllRead}
              onClick={() => markAllAsRead()}
              leftIcon={<AppIcon name="check" size={16} />}
            >
              Mark All Read
            </Button>
          ) : null}
          {notifications.length > 0 ? (
            <>
              <Button
                variant="outline"
                size="sm"
                loading={isDeletingOld}
                onClick={handleDeleteOld}
              >
                Clean Old (30d)
              </Button>
              <Button
                variant="outline"
                size="sm"
                loading={isClearingAll}
                onClick={handleClearAll}
                leftIcon={<AppIcon name="trash-2" size={16} />}
              >
                Clear All
              </Button>
            </>
          ) : null}
        </div>
      </GlassCard>

      <div className="shrink-0">
        <ScrollableTabs
          tabs={filterTabs}
          activeKey={activeFilter}
          onChange={setActiveFilter}
          size="sm"
          ariaLabel="Filter notifications"
        />
      </div>

      <div className="min-w-0 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1">
        {isLoading ? (
          <div className="space-y-3">
            <Skeleton height={88} />
            <Skeleton height={88} />
            <Skeleton height={88} />
          </div>
        ) : isError ? (
          <RetryErrorState
            title="Unable to load notifications"
            message={
              error instanceof Error
                ? error.message
                : 'Please try again in a moment.'
            }
            onRetry={() => void refetch()}
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon="bell"
            title="No notifications"
            description={
              activeFilter === 'ALL'
                ? 'New trip invites, split alerts, and settlement updates will appear here.'
                : 'No notifications match the selected filter.'
            }
            actionLabel={activeFilter !== 'ALL' ? 'Show All' : undefined}
            onAction={activeFilter !== 'ALL' ? () => setActiveFilter('ALL') : undefined}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 pb-1">
            {filtered.map((item) => {
              const iconName = TYPE_ICONS[item.type] || 'bell';
              const busy = actionInProgressId === item._id;
              const customButtons = item.actionButtons;

              return (
                <GlassCard
                  key={item._id}
                  variant="medium"
                  padding="md"
                  className="space-y-3"
                >
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => handleNavigateNotification(item)}
                    className="flex min-w-0 flex-1 items-start gap-3 text-left cursor-pointer"
                  >
                    <div
                      className="inline-flex items-center justify-center rounded-xl p-2 shrink-0"
                      style={{
                        backgroundColor: item.isRead
                          ? 'var(--token-semantic-colors-surface-sunken)'
                          : 'var(--token-semantic-colors-interaction-primary-soft)',
                        color: item.isRead
                          ? 'var(--token-semantic-colors-text-secondary)'
                          : 'var(--token-semantic-colors-interaction-primary-default)',
                      }}
                    >
                      <AppIcon name={iconName} size={18} />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Typography variant="bodySm" weight="bold" color="textPrimary">
                          {item.title}
                        </Typography>
                        {!item.isRead ? <Badge variant="info" label="New" /> : null}
                        {(() => {
                          const cs = String(
                            (item.data as Record<string, unknown> | undefined)?.claimStatus || '',
                          ).toLowerCase();
                          if (cs === 'withdrawn') return <Badge variant="neutral" label="Withdrawn" />;
                          if (cs === 'confirmed') return <Badge variant="success" label="Confirmed" />;
                          if (cs === 'rejected') return <Badge variant="danger" label="Rejected" />;
                          if (cs === 'superseded') return <Badge variant="neutral" label="Superseded" />;
                          return null;
                        })()}
                      </div>
                      <Typography variant="caption" color="textSecondary">
                        {item.message}
                      </Typography>
                      <Typography variant="caption" color="textTertiary">
                        {formatNotifTime(item.createdAt)}
                      </Typography>
                    </div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    {!item.isRead ? (
                      <button
                        type="button"
                        onClick={() => markAsRead(item._id)}
                        aria-label="Mark as read"
                        className="p-1.5 rounded-lg cursor-pointer"
                        style={{ color: 'var(--token-semantic-colors-interaction-primary-default)' }}
                      >
                        <AppIcon name="check" size={16} />
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => deleteNotification(item._id)}
                      aria-label="Delete notification"
                      className="p-1.5 rounded-lg cursor-pointer"
                      style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                    >
                      <AppIcon name="trash-2" size={16} />
                    </button>
                  </div>
                </div>

                {isActionableItem(item) &&
                Array.isArray(customButtons) &&
                customButtons.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {customButtons.map((btn, idx) => (
                      <Button
                        key={`${item._id}-btn-${idx}`}
                        variant={idx === 0 ? 'primary' : 'outline'}
                        size="sm"
                        loading={busy}
                        disabled={busy}
                        onClick={() => {
                          const normalizedBtnUrl = normalizeNotificationActionUrl(
                            btn.actionUrl,
                          );
                          if (normalizedBtnUrl) {
                            if (!item.isRead) markAsRead(item._id);
                            router.push(normalizedBtnUrl);
                          } else {
                            void handleAction(
                              item,
                              btn.action || 'accept',
                              btn.value,
                            );
                          }
                        }}
                      >
                        {btn.label || 'Open'}
                      </Button>
                    ))}
                  </div>
                ) : isActionableItem(item) ? (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Button
                      variant="primary"
                      size="sm"
                      loading={busy}
                      disabled={busy}
                      onClick={() => void handleAction(item, 'accept')}
                    >
                      Accept
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      onClick={() => void handleAction(item, 'decline')}
                    >
                      Decline
                    </Button>
                  </div>
                ) : null}
                </GlassCard>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
