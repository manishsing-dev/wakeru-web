'use client';

import React, { useId, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { apiClient } from '@/api/client';
import { useAuth } from '@/features/auth/AuthContext';
import { useDebouncedValue } from '@/hooks/useDebounce';
import { formatCurrency, formatShortDate, getInitials } from '@/lib/formatters';
import { friendBalances, friendNet, type FriendBalance } from '@/lib/friendBalances';
import { showConfirmDialog } from '@/stores/dialog.store';
import { showToast } from '@/stores/toast.store';
import { FilterBar } from '@/design-system/components/FilterBar';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { useCardSurfaceClass } from '@/design-system/components/GlassCard';
import { EmptyState, RetryErrorState, Skeleton, SkeletonList } from '@/design-system/components/Feedback';
import { Input } from '@/design-system/components/Input';
import { Modal } from '@/design-system/components/Modal';
import { Typography } from '@/design-system/components/Typography';
import { WorkspaceHeaderPattern } from '@/design-system/components/WorkspaceHeaderPattern';

/* -------------------------------------------------------------------------- */
/* Types matching /api/v1/friends/* responses                                 */
/* -------------------------------------------------------------------------- */

export interface FriendItem extends FriendBalance {
  userId: string;
  displayName: string;
  photoURL?: string;
  email?: string;
  totalSharedTrips: number;
  countries: number;
  isFriend: boolean;
  hasPendingRequest: boolean;
  friendshipStatus: string;
  isMuted: boolean;
}

export interface FriendRequestItem {
  _id: string;
  fromUserId: string;
  fromName: string;
  fromPhotoURL?: string;
  toUserId: string;
  toName: string;
  toPhotoURL?: string;
  status: 'pending' | 'accepted' | 'rejected' | 'cancelled' | string;
  message?: string;
  expiresAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface TripInviteItem {
  _id?: string;
  id?: string;
  tripId?: string;
  tripTitle?: string;
  destination?: string;
  tripDestination?: string;
  invitedBy?: string;
  invitedByName?: string;
  invitedByPhotoURL?: string;
  fromUserId?: string;
  fromName?: string;
  isSentToMe?: boolean;
  isSentByMe?: boolean;
  respondedAt?: string;
  sentTo?: {
    userId?: string;
    displayName?: string;
    photoURL?: string;
  };
  startDate?: string;
  tripStartDate?: string;
  endDate?: string;
  tripEndDate?: string;
  createdAt?: string;
  status?: string;
}

export interface FriendSuggestionItem {
  userId: string;
  displayName: string;
  photoURL?: string;
  reason?: string;
}

type FriendsTab = 'friends' | 'requests' | 'invites';
type FriendFilter = 'all' | 'unsettled' | 'muted';

const DEFAULT_INVITE_MESSAGE =
  "Hey! Let's connect on Wakeru to plan trips & split costs.";

const NUMERIC_STYLE: React.CSSProperties = {
  fontFamily: 'var(--token-semantic-typography-numeric-family)',
  fontVariantNumeric: 'var(--token-semantic-typography-currency-variant)',
};

const TEXTAREA_STYLE: React.CSSProperties = {
  borderRadius: 'var(--token-semantic-radii-control)',
  borderColor: 'var(--token-component-colors-input-border)',
  backgroundColor: 'var(--token-component-colors-input-background)',
  color: 'var(--token-component-colors-input-text)',
  fontSize: 'var(--token-semantic-typography-body-size)',
  outlineColor: 'var(--token-component-colors-input-focus)',
};

/* -------------------------------------------------------------------------- */
/* Lightweight API adapter (swap with @/hooks/useFriends if you already have) */
/* -------------------------------------------------------------------------- */

async function unwrapResponse<T>(promise: Promise<{ data?: { data?: T } & T }>): Promise<T> {
  const res = await promise;
  const body = res?.data;
  if (body && typeof body === 'object' && 'data' in body && body.data !== undefined) {
    return body.data as T;
  }
  return body as T;
}

const friendsService = {
  getFriends: () =>
    unwrapResponse<{ friends: FriendItem[]; count: number }>(
      apiClient.get('/friends'),
    ),
  getRequests: () =>
    unwrapResponse<{ requests: FriendRequestItem[]; count: number }>(
      apiClient.get('/friends/requests'),
    ),
  getTripInvites: () =>
    unwrapResponse<{ invites: TripInviteItem[]; count: number }>(
      apiClient.get('/friends/trip-invites'),
    ),
  getSuggestions: () =>
    unwrapResponse<{ suggestions: FriendSuggestionItem[] }>(
      apiClient.get('/friends/suggestions'),
    ),
  sendRequest: (payload: { toUserId?: string; email?: string; message?: string }) =>
    apiClient.post('/friends/request', payload),
  acceptRequest: (requestId: string) =>
    apiClient.post(`/friends/request/${requestId}/accept`),
  declineRequest: (requestId: string) =>
    apiClient.post(`/friends/request/${requestId}/decline`),
  cancelRequest: (requestId: string) =>
    apiClient.delete(`/friends/request/${requestId}`),
  toggleMute: (userId: string, isMuted: boolean) =>
    apiClient.post(`/friends/${userId}/mute`, { mute: isMuted }),
  removeFriend: (userId: string) => apiClient.delete(`/friends/${userId}`),
  respondTripInvite: (payload: {
    tripId: string;
    response: 'interested' | 'going' | 'maybe' | 'declined';
    inviterUid: string;
  }) => apiClient.post('/friends/trip-invite/respond', payload),
};

/* -------------------------------------------------------------------------- */
/* Resilient Avatar with Initials Fallback                                    */
/* -------------------------------------------------------------------------- */

function PersonAvatar({
  name,
  photoURL,
  size = 'md',
}: {
  name: string;
  photoURL?: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const dimClass =
    size === 'sm' ? 'h-9 w-9 text-xs' : size === 'lg' ? 'h-12 w-12 text-sm' : 'h-10 w-10 text-xs';

  const hasValidPhoto = Boolean(photoURL && photoURL.trim() && !imgFailed);

  if (hasValidPhoto) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={photoURL}
        alt={name}
        onError={() => setImgFailed(true)}
        className={`${dimClass} shrink-0 rounded-full border object-cover`}
        style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`${dimClass} inline-flex shrink-0 items-center justify-center rounded-full border font-bold`}
      style={{
        borderColor: 'var(--token-semantic-colors-border-subtle)',
        backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
        color: 'var(--token-semantic-colors-interaction-primary-default)',
      }}
    >
      {getInitials(name || '?')}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Main Client Component                                                      */
/* -------------------------------------------------------------------------- */

export function FriendsClient() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const inviteNoteId = useId();
  const workspaceSurfaceClass = useCardSurfaceClass();

  const currentUserIds = useMemo(() => {
    const ids = new Set<string>();
    const raw = user as Record<string, unknown> | null | undefined;
    if (typeof raw?._id === 'string') ids.add(raw._id);
    if (typeof raw?.id === 'string') ids.add(raw.id);
    if (typeof raw?.uid === 'string') ids.add(raw.uid);
    if (typeof raw?.firebaseUid === 'string') ids.add(raw.firebaseUid);
    return ids;
  }, [user]);

  const baseCurrency =
    ((user as Record<string, unknown> | null | undefined)?.defaultCurrency as string) || 'INR';

  const [activeTab, setActiveTab] = useState<FriendsTab>('friends');
  const [friendFilter, setFriendFilter] = useState<FriendFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearchQuery = useDebouncedValue(searchQuery, 250);

  // Invite modal state
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteMessage, setInviteMessage] = useState(DEFAULT_INVITE_MESSAGE);
  const [pendingSuggestionId, setPendingSuggestionId] = useState<string | null>(null);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);

  // Queries
  const friendsQuery = useQuery({
    queryKey: ['friends', 'list'],
    queryFn: friendsService.getFriends,
    staleTime: 30_000,
  });

  const requestsQuery = useQuery({
    queryKey: ['friends', 'requests'],
    queryFn: friendsService.getRequests,
    staleTime: 30_000,
  });

  const invitesQuery = useQuery({
    queryKey: ['friends', 'trip-invites'],
    queryFn: friendsService.getTripInvites,
    staleTime: 30_000,
  });

  const suggestionsQuery = useQuery({
    queryKey: ['friends', 'suggestions'],
    queryFn: friendsService.getSuggestions,
    staleTime: 60_000,
  });

  const invalidateFriends = () => {
    void queryClient.invalidateQueries({ queryKey: ['friends'] });
  };

  // Mutations
  const sendRequestMutation = useMutation({
    mutationFn: friendsService.sendRequest,
    onSuccess: () => {
      invalidateFriends();
      setPendingSuggestionId(null);
    },
    onError: (err) => {
      setPendingSuggestionId(null);
      showToast.fromError(err, 'Could not send friend request');
    },
  });

  const acceptRequestMutation = useMutation({
    mutationFn: friendsService.acceptRequest,
    onSuccess: () => {
      invalidateFriends();
      setBusyActionId(null);
      showToast.success('Request Accepted', 'Added to your travel circle.');
    },
    onError: (err) => {
      setBusyActionId(null);
      showToast.fromError(err, 'Could not accept request');
    },
  });

  const declineRequestMutation = useMutation({
    mutationFn: friendsService.declineRequest,
    onSuccess: () => {
      invalidateFriends();
      setBusyActionId(null);
      showToast.success('Request Declined');
    },
    onError: (err) => {
      setBusyActionId(null);
      showToast.fromError(err, 'Could not decline request');
    },
  });

  const cancelRequestMutation = useMutation({
    mutationFn: friendsService.cancelRequest,
    onSuccess: () => {
      invalidateFriends();
      setBusyActionId(null);
      showToast.success('Request Cancelled', 'Pending invitation withdrawn.');
    },
    onError: (err) => {
      setBusyActionId(null);
      showToast.fromError(err, 'Could not cancel request');
    },
  });

  const toggleMuteMutation = useMutation({
    mutationFn: ({ userId, isMuted }: { userId: string; isMuted: boolean }) =>
      friendsService.toggleMute(userId, isMuted),
    onSuccess: (_res, vars) => {
      invalidateFriends();
      setBusyActionId(null);
      showToast.success(
        vars.isMuted ? 'Notifications Muted' : 'Notifications Unmuted',
      );
    },
    onError: (err) => {
      setBusyActionId(null);
      showToast.fromError(err, 'Could not update mute status');
    },
  });

  const removeFriendMutation = useMutation({
    mutationFn: friendsService.removeFriend,
    onSuccess: () => {
      invalidateFriends();
      setBusyActionId(null);
      showToast.success('Companion Removed');
    },
    onError: (err) => {
      setBusyActionId(null);
      showToast.fromError(err, 'Could not remove companion');
    },
  });

  const acceptInviteMutation = useMutation({
    mutationFn: ({ tripId, inviterUid }: { tripId: string; inviterUid: string }) =>
      friendsService.respondTripInvite({
        tripId,
        response: 'going',
        inviterUid,
      }),
    onSuccess: () => {
      invalidateFriends();
      void queryClient.invalidateQueries({ queryKey: ['trips'] });
      void queryClient.invalidateQueries({ queryKey: ['joinRequests'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      setBusyActionId(null);
      showToast.success('Request Sent', 'Marked as going — trip join request submitted.');
    },
    onError: (err) => {
      setBusyActionId(null);
      showToast.fromError(err, 'Could not accept trip invite');
    },
  });

  const declineInviteMutation = useMutation({
    mutationFn: ({ tripId, inviterUid }: { tripId: string; inviterUid: string }) =>
      friendsService.respondTripInvite({
        tripId,
        response: 'declined',
        inviterUid,
      }),
    onSuccess: () => {
      invalidateFriends();
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      setBusyActionId(null);
      showToast.success('Trip Invite Declined');
    },
    onError: (err) => {
      setBusyActionId(null);
      showToast.fromError(err, 'Could not decline trip invite');
    },
  });

  // Normalized lists
  const friends = useMemo(() => Array.isArray(friendsQuery.data?.friends) ? friendsQuery.data.friends : [], [friendsQuery.data]);
  const requests = useMemo(() => Array.isArray(requestsQuery.data?.requests) ? requestsQuery.data.requests : [], [requestsQuery.data]);
  const invites = useMemo(
    () =>
      (Array.isArray(invitesQuery.data?.invites) ? invitesQuery.data.invites : []).filter(
        (invite) =>
          !invite.isSentByMe &&
          !invite.respondedAt &&
          (invite.status || 'interested') === 'interested',
      ),
    [invitesQuery.data],
  );
  const suggestions = useMemo(
    () => Array.isArray(suggestionsQuery.data?.suggestions) ? suggestionsQuery.data.suggestions : [],
    [suggestionsQuery.data],
  );

  type LoadState = 'loading' | 'unavailable' | 'ready';
  const loadState = (valid: boolean, pending: boolean, failed: boolean, paused: boolean): LoadState =>
    failed || (!valid && paused) ? 'unavailable' : valid ? 'ready' : pending ? 'loading' : 'unavailable';
  const friendsState = loadState(Array.isArray(friendsQuery.data?.friends), friendsQuery.isPending, friendsQuery.isError, friendsQuery.fetchStatus === 'paused');
  const requestsState = loadState(Array.isArray(requestsQuery.data?.requests), requestsQuery.isPending, requestsQuery.isError, requestsQuery.fetchStatus === 'paused');
  const invitesState = loadState(Array.isArray(invitesQuery.data?.invites), invitesQuery.isPending, invitesQuery.isError, invitesQuery.fetchStatus === 'paused');
  const suggestionsState = loadState(Array.isArray(suggestionsQuery.data?.suggestions), suggestionsQuery.isPending, suggestionsQuery.isError, suggestionsQuery.fetchStatus === 'paused');
  const suggestionStates = [friendsState, requestsState, suggestionsState];
  const suggestionLoading = suggestionStates.includes('loading');
  const suggestionUnavailable = suggestionStates.includes('unavailable');
  const countLabel = (state: LoadState, length: number) => state === 'ready' ? length : state === 'loading' ? '…' : '—';

  // Split incoming vs sent requests cleanly
  const userNameLower = user?.name?.toLowerCase();
  const { incomingRequests, sentRequests, pendingTargetIds } = useMemo(() => {
    const incoming: FriendRequestItem[] = [];
    const sent: FriendRequestItem[] = [];
    const targetIds = new Set<string>();

    requests.forEach((req) => {
      const isOutgoing =
        currentUserIds.size > 0
          ? currentUserIds.has(req.fromUserId)
          : Boolean(userNameLower && req.fromName.toLowerCase() === userNameLower);

      if (isOutgoing) {
        sent.push(req);
        if (req.status === 'pending') targetIds.add(req.toUserId);
      } else {
        incoming.push(req);
        if (req.status === 'pending') targetIds.add(req.fromUserId);
      }
    });

    return { incomingRequests: incoming, sentRequests: sent, pendingTargetIds: targetIds };
  }, [requests, currentUserIds, userNameLower]);

  const friendUserIds = useMemo(
    () => new Set(friends.map((f) => f.userId)),
    [friends],
  );

  // Filter suggestions that aren't already friends
  const visibleSuggestions = useMemo(
    () => suggestions.filter((s) => !friendUserIds.has(s.userId)),
    [suggestions, friendUserIds],
  );

  // Filtered friends list
  const filteredFriends = useMemo(() => {
    const q = debouncedSearchQuery.trim().toLowerCase();
    return friends.filter((friend) => {
      if (friendFilter === 'unsettled' && !friendBalances(friend, baseCurrency).some((row) => row.settlementBalance !== 0)) {
        return false;
      }
      if (friendFilter === 'muted' && !friend.isMuted) {
        return false;
      }
      if (!q) return true;
      return (
        friend.displayName.toLowerCase().includes(q) ||
        (friend.email || '').toLowerCase().includes(q)
      );
    });
  }, [friends, friendFilter, debouncedSearchQuery, baseCurrency]);

  // Summary metrics
  const totals = useMemo(() => friendNet(friends, baseCurrency), [friends, baseCurrency]);
  const multiple = (totals?.size ?? 0) > 1;
  const [netCurrency, totalNetBalance] = totals?.entries().next().value ?? [baseCurrency, 0];
  const netIsZero = Math.abs(totalNetBalance) < 0.01;
  const netIsPositive = !netIsZero && totalNetBalance > 0;

  const handleConnectSuggestion = async (suggestion: FriendSuggestionItem) => {
    setPendingSuggestionId(suggestion.userId);
    try {
      await sendRequestMutation.mutateAsync({
        toUserId: suggestion.userId,
        message: DEFAULT_INVITE_MESSAGE,
      });
      showToast.success('Request Sent', `Invitation sent to ${suggestion.displayName}.`);
    } catch {
      // Handled in mutation onError
    }
  };

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inviteEmail.trim();
    if (!trimmed) {
      showToast.warning('Email Required', 'Enter your companion’s email address.');
      return;
    }
    try {
      await sendRequestMutation.mutateAsync({
        email: trimmed,
        message: inviteMessage.trim() || DEFAULT_INVITE_MESSAGE,
      });
      setInviteEmail('');
      setInviteMessage(DEFAULT_INVITE_MESSAGE);
      setInviteModalOpen(false);
      showToast.success('Request Sent', `Friend invitation sent to ${trimmed}.`);
    } catch {
      // Handled in mutation onError
    }
  };

  const tabs: Array<{
    key: FriendsTab;
    label: string;
    count: number | string;
    icon: React.ComponentProps<typeof AppIcon>['name'];
    highlight?: boolean;
  }> = [
    { key: 'friends', label: 'Companions', count: countLabel(friendsState, friends.length), icon: 'users' },
    {
      key: 'requests',
      label: 'Requests',
      count: countLabel(requestsState, requests.length),
      icon: 'user-plus',
      highlight: requestsState === 'ready' && incomingRequests.length > 0,
    },
    {
      key: 'invites',
      label: 'Trip Invites',
      count: countLabel(invitesState, invites.length),
      icon: 'mail',
      highlight: invitesState === 'ready' && invites.length > 0,
    },
  ];

  return (
    <div className="workspace-page space-y-4">
      {/* Top Header */}
      <header data-workspace-pattern-header="" className="card-solid relative isolate flex flex-wrap items-center justify-between gap-3 overflow-hidden rounded-[var(--token-semantic-radii-card)] p-4 sm:p-5">
        <WorkspaceHeaderPattern />
        <div className="min-w-0">
          <Typography variant="h2" weight="bold" color="textPrimary" truncate>
            Friends &amp; Companions
          </Typography>
          <Typography variant="caption" color="textSecondary" truncate>
            Manage your travel circle, pending requests, trip invites, and shared balances.
          </Typography>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => router.push('/settlements')}
            leftIcon={<AppIcon name="wallet" size={14} />}
          >
            Settlements
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => setInviteModalOpen(true)}
            leftIcon={<AppIcon name="user-plus" size={14} />}
          >
            Add Friend
          </Button>
        </div>
      </header>

      {/* Compact KPI Summary Strip */}
      <div className="grid shrink-0 grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          {
            label: 'Companions',
            state: friendsState,
            value: String(friends.length),
            sub: friends.length === 1 ? 'Active connection' : 'Active connections',
            icon: 'users' as const,
            tone: 'default' as const,
          },
          {
            label: 'Pending Requests',
            state: requestsState,
            value: String(requests.length),
            sub: `${incomingRequests.length} incoming · ${sentRequests.length} sent`,
            icon: 'user-plus' as const,
            tone: incomingRequests.length > 0 ? ('accent' as const) : ('default' as const),
          },
          {
            label: 'Trip Invites',
            state: invitesState,
            value: String(invites.length),
            sub: invites.length > 0 ? 'Awaiting response' : 'All caught up',
            icon: 'mail' as const,
            tone: invites.length > 0 ? ('accent' as const) : ('default' as const),
          },
          {
            label: 'Net Balance',
            state: friendsState,
            value: !totals ? 'Unavailable' : multiple ? `${totals.size} currencies` : `${netIsZero ? '' : netIsPositive ? '+' : '-'}${formatCurrency(
              Math.abs(totalNetBalance),
              netCurrency,
            )}`,
            sub: multiple || !totals ? 'See individual balances' : netIsZero ? 'Zero net balance' : netIsPositive ? 'Owed to you' : 'You owe',
            icon: 'wallet' as const,
            tone: multiple || !totals || netIsZero
              ? ('default' as const)
              : netIsPositive
                ? ('positive' as const)
                : ('negative' as const),
          },
        ].map((kpi) => (
          <Card key={kpi.label} variant="outlined" padding="sm" className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span
                className="font-mono font-bold uppercase"
                style={{
                  fontSize: 'var(--token-semantic-typography-overline-size)',
                  letterSpacing: 'var(--token-primitive-letter-spacing-label)',
                  color: 'var(--token-semantic-colors-text-tertiary)',
                }}
              >
                {kpi.label}
              </span>
              <AppIcon
                name={kpi.icon}
                size={15}
                color={
                  kpi.tone === 'accent'
                    ? 'var(--token-semantic-colors-interaction-primary-default)'
                    : 'var(--token-semantic-colors-text-tertiary)'
                }
              />
            </div>

            {kpi.state === 'loading' ? (
              <div role="status" aria-label={`Loading ${kpi.label}`} className="space-y-1.5">
                <Skeleton width="48%" height={20} />
                <Skeleton width="74%" height={12} />
              </div>
            ) : kpi.state === 'unavailable' ? (
              <p className="text-xs font-semibold text-secondary">Unavailable</p>
            ) : (
              <>
            <p
              className="truncate text-lg font-extrabold tracking-tight tabular-nums sm:text-xl"
              style={{
                ...NUMERIC_STYLE,
                color:
                  kpi.tone === 'positive'
                    ? 'var(--token-semantic-colors-balance-owed-to-me-text)'
                    : kpi.tone === 'negative'
                      ? 'var(--token-semantic-colors-balance-i-owe-text)'
                      : 'var(--token-semantic-colors-text-primary)',
              }}
            >
              {kpi.value}
            </p>

            <p
              className="truncate text-[11px]"
              style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
            >
              {kpi.sub}
            </p>
              </>
            )}
          </Card>
        ))}
      </div>

      {/* Main 12-Column Workspace */}
      <div className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-12">
        {/* Left 8 Columns: Tabbed Companions, Requests & Trip Invites */}
        <section
          className={`${workspaceSurfaceClass} flex min-w-0 flex-col overflow-hidden lg:col-span-8`}
          style={{
            borderRadius: 'var(--token-semantic-radii-card)',
          }}
        >
          {/* Tab Header */}
          <div
            className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b px-4 py-3 sm:px-5"
            style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
          >
            <div
              role="tablist"
              aria-label="Friends sections"
              className="flex items-center gap-1 overflow-x-auto border p-1 scrollbar-none"
              style={{
                borderRadius: 'var(--token-semantic-radii-pill)',
                borderColor: 'var(--token-semantic-colors-border-subtle)',
                backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
              }}
            >
              {tabs.map((tab) => {
                const selected = activeTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setActiveTab(tab.key)}
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-colors"
                    style={{
                      backgroundColor: selected
                        ? 'var(--token-semantic-colors-interaction-primary-default)'
                        : 'transparent',
                      color: selected
                        ? 'var(--token-semantic-colors-interaction-on-primary)'
                        : 'var(--token-semantic-colors-text-secondary)',
                    }}
                  >
                    <AppIcon name={tab.icon} size={13} />
                    <span>{tab.label}</span>
                    <span className="opacity-85 tabular-nums">{tab.count}</span>
                    {tab.highlight && !selected ? (
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 rounded-full"
                        style={{
                          backgroundColor:
                            'var(--token-semantic-colors-interaction-primary-default)',
                        }}
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>

          </div>

          <div className="space-y-4 p-4 sm:p-5">
            {/* TAB 1: COMPANIONS */}
            {activeTab === 'friends' ? (
              friendsState === 'loading' ? (
                <SkeletonList label="Loading companions…" />
              ) : friendsState === 'unavailable' ? (
                <RetryErrorState
                  title="Could not load companions"
                  message="Please try again."
                  isRetrying={friendsQuery.isFetching}
                  onRetry={() => void friendsQuery.refetch()}
                />
              ) : (
                <div className="space-y-3.5">
                  {friends.length > 0 ? (
                    <FilterBar
                      searchValue={searchQuery}
                      onSearchChange={setSearchQuery}
                      searchPlaceholder="Search companions by name or email..."
                      activeFilterCount={Number(friendFilter !== 'all')}
                      onResetFilters={() => setFriendFilter('all')}
                    >
              <div role="group" aria-label="Filter companions" className="flex flex-wrap items-center gap-1">
                {(['all', 'unsettled', 'muted'] as const).map((filterKey) => {
                  const active = friendFilter === filterKey;
                  return (
                    <button
                      key={filterKey}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setFriendFilter(filterKey)}
                      className="cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-semibold capitalize transition-colors"
                      style={{
                        borderColor: active
                          ? 'var(--token-semantic-colors-interaction-primary-default)'
                          : 'var(--token-semantic-colors-border-subtle)',
                        backgroundColor: active
                          ? 'var(--token-semantic-colors-interaction-primary-soft)'
                          : 'var(--token-semantic-colors-surface-sunken)',
                        color: active
                          ? 'var(--token-semantic-colors-interaction-primary-default)'
                          : 'var(--token-semantic-colors-text-secondary)',
                      }}
                    >
                      {filterKey}
                    </button>
                  );
                })}
              </div>
                    </FilterBar>
                  ) : null}

                  {filteredFriends.length === 0 ? (
                    <EmptyState
                      compact
                      contained={false}
                      icon="users"
                      title={
                        friends.length === 0
                          ? 'No travel companions yet'
                          : 'No matching companions'
                      }
                      description={
                        friends.length === 0
                          ? 'Connect with friends from your past trips or send an email invite to share ledgers.'
                          : 'Try adjusting your search or filter.'
                      }
                      actionLabel={friends.length === 0 ? 'Add Friend' : 'Clear Filters'}
                      onAction={() => {
                        if (friends.length === 0) {
                          setInviteModalOpen(true);
                        } else {
                          setSearchQuery('');
                          setFriendFilter('all');
                        }
                      }}
                    />
                  ) : (
                    <div className="space-y-2.5">
                      {filteredFriends.map((friend) => {
                        const rows = friendBalances(friend, baseCurrency);
                        const grouped = rows.length !== 1;
                        const bal = rows[0]?.settlementBalance ?? 0;
                        const isSettled = rows.length > 0 && rows.every((row) => row.settlementBalance === 0);
                        const owesYou = !isSettled && bal > 0;
                        const isRowBusy = busyActionId === friend.userId;

                        return (
                          <article
                            key={friend.userId}
                            className="flex flex-col justify-between gap-3 border p-3.5 transition-colors hover:bg-surface-muted sm:flex-row sm:items-center"
                            style={{
                              borderRadius: 'var(--token-semantic-radii-control)',
                              borderColor: 'var(--token-semantic-colors-border-subtle)',
                              backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                            }}
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              <PersonAvatar
                                name={friend.displayName}
                                photoURL={friend.photoURL}
                                size="lg"
                              />
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <p
                                    className="truncate text-sm font-bold"
                                    style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                                  >
                                    {friend.displayName}
                                  </p>
                                  {friend.isMuted ? (
                                    <Badge variant="neutral" size="sm">
                                      Muted
                                    </Badge>
                                  ) : null}
                                </div>
                                {friend.email ? (
                                  <p
                                    className="truncate text-xs"
                                    style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                                  >
                                    {friend.email}
                                  </p>
                                ) : null}
                                <div
                                  className="flex flex-wrap items-center gap-x-3 gap-y-0.5 pt-0.5 text-[11px]"
                                  style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                                >
                                  <span className="inline-flex items-center gap-1">
                                    <AppIcon name="briefcase" size={11} />
                                    {friend.totalSharedTrips}{' '}
                                    {friend.totalSharedTrips === 1 ? 'shared trip' : 'shared trips'}
                                  </span>
                                  {friend.countries > 0 ? (
                                    <span className="inline-flex items-center gap-1">
                                      <AppIcon name="globe" size={11} />
                                      {friend.countries}{' '}
                                      {friend.countries === 1 ? 'country' : 'countries'}
                                    </span>
                                  ) : null}
                                </div>
                              </div>
                            </div>

                            {/* Balance + Actions */}
                            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-t pt-2.5 sm:justify-end sm:border-t-0 sm:pt-0"
                              style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                            >
                              <div className="text-left sm:text-right">
                                <span
                                  className="block text-[10px] font-semibold uppercase"
                                  style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                                >
                                  {grouped || isSettled ? 'Balance' : owesYou ? 'Owes you' : 'You owe'}
                                </span>
                                <span
                                  className="text-sm font-extrabold tabular-nums"
                                  style={{
                                    ...NUMERIC_STYLE,
                                    color: grouped || isSettled
                                      ? 'var(--token-semantic-colors-text-secondary)'
                                      : owesYou
                                        ? 'var(--token-semantic-colors-balance-owed-to-me-text)'
                                        : 'var(--token-semantic-colors-balance-i-owe-text)',
                                  }}
                                >
                                  {!rows.length ? 'Unavailable' : grouped ? rows.map((row) => (
                                    <span className="block" key={row.baseCurrency}>
                                      {row.baseCurrency} {formatCurrency(row.settlementBalance, row.baseCurrency)}
                                    </span>
                                  )) : isSettled
                                    ? 'Settled'
                                    : `${owesYou ? '+' : '-'}${formatCurrency(
                                        Math.abs(bal),
                                        rows[0].baseCurrency,
                                      )}`}
                                </span>
                              </div>

                              <div className="flex items-center gap-1">
                                {!isSettled ? (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => router.push('/settlements')}
                                  >
                                    {grouped ? 'Review' : owesYou ? 'Remind' : 'Settle'}
                                  </Button>
                                ) : null}
                                <button
                                  type="button"
                                  disabled={isRowBusy}
                                  onClick={() => {
                                    setBusyActionId(friend.userId);
                                    toggleMuteMutation.mutate({
                                      userId: friend.userId,
                                      isMuted: !friend.isMuted,
                                    });
                                  }}
                                  aria-label={
                                    friend.isMuted
                                      ? `Unmute ${friend.displayName}`
                                      : `Mute ${friend.displayName}`
                                  }
                                  title={friend.isMuted ? 'Unmute notifications' : 'Mute notifications'}
                                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border transition-colors hover:bg-surface-muted disabled:opacity-50"
                                  style={{
                                    borderColor: 'var(--token-semantic-colors-border-subtle)',
                                    backgroundColor: 'var(--token-semantic-colors-surface-raised)',
                                    color: 'var(--token-semantic-colors-text-secondary)',
                                  }}
                                >
                                  <AppIcon name={friend.isMuted ? 'bell' : 'bell-off'} size={14} />
                                </button>
                                <button
                                  type="button"
                                  disabled={isRowBusy}
                                  onClick={() =>
                                    showConfirmDialog({
                                      title: `Remove ${friend.displayName}?`,
                                      message:
                                        'They will be removed from your companions list. Existing shared trip expenses remain untouched.',
                                      confirmLabel: 'Remove',
                                      destructive: true,
                                      onConfirm: () => {
                                        setBusyActionId(friend.userId);
                                        removeFriendMutation.mutate(friend.userId);
                                      },
                                    })
                                  }
                                  aria-label={`Remove ${friend.displayName}`}
                                  title="Remove companion"
                                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border transition-colors hover:bg-surface-muted disabled:opacity-50"
                                  style={{
                                    borderColor: 'var(--token-semantic-colors-border-subtle)',
                                    backgroundColor: 'var(--token-semantic-colors-surface-raised)',
                                    color: 'var(--token-semantic-colors-text-tertiary)',
                                  }}
                                >
                                  <AppIcon name="trash-2" size={14} />
                                </button>
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>
              )
            ) : null}

            {/* TAB 2: CONNECTION REQUESTS */}
            {activeTab === 'requests' ? (
              requestsState === 'loading' ? (
                <SkeletonList label="Loading requests…" />
              ) : requestsState === 'unavailable' ? (
                <RetryErrorState
                  title="Could not load requests"
                  message="Please try again."
                  isRetrying={requestsQuery.isFetching}
                  onRetry={() => void requestsQuery.refetch()}
                />
              ) : requests.length === 0 ? (
                <EmptyState
                  compact
                  contained={false}
                  icon="user-plus"
                  title="No pending requests"
                  description="Incoming and sent friend requests appear here."
                />
              ) : (
                <div className="space-y-4">
                  {/* Incoming Requests */}
                  {incomingRequests.length > 0 ? (
                    <div className="space-y-2">
                      <Typography variant="overline" weight="bold" color="textTertiary">
                        INCOMING ({incomingRequests.length})
                      </Typography>
                      {incomingRequests.map((req) => {
                        const isRowBusy = busyActionId === req._id;
                        return (
                          <article
                            key={req._id}
                            className="flex flex-col justify-between gap-3 border p-3.5 sm:flex-row sm:items-center"
                            style={{
                              borderRadius: 'var(--token-semantic-radii-control)',
                              borderColor:
                                'var(--token-semantic-colors-interaction-primary-default)',
                              backgroundColor:
                                'var(--token-semantic-colors-interaction-primary-soft)',
                            }}
                          >
                            <div className="flex min-w-0 items-start gap-3">
                              <PersonAvatar
                                name={req.fromName}
                                photoURL={req.fromPhotoURL}
                                size="md"
                              />
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <p
                                    className="truncate text-sm font-bold"
                                    style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                                  >
                                    {req.fromName}
                                  </p>
                                  {req.createdAt ? (
                                    <span
                                      className="text-[11px]"
                                      style={{
                                        color: 'var(--token-semantic-colors-text-tertiary)',
                                      }}
                                    >
                                      {formatShortDate(req.createdAt)}
                                    </span>
                                  ) : null}
                                </div>
                                {req.message ? (
                                  <p
                                    className="line-clamp-2 text-xs"
                                    style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                                  >
                                    &ldquo;{req.message}&rdquo;
                                  </p>
                                ) : null}
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-2">
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={isRowBusy}
                                onClick={() => {
                                  setBusyActionId(req._id);
                                  declineRequestMutation.mutate(req._id);
                                }}
                              >
                                Decline
                              </Button>
                              <Button
                                variant="primary"
                                size="sm"
                                isLoading={isRowBusy && acceptRequestMutation.isPending}
                                onClick={() => {
                                  setBusyActionId(req._id);
                                  acceptRequestMutation.mutate(req._id);
                                }}
                              >
                                Accept
                              </Button>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  ) : null}

                  {/* Sent Requests */}
                  {sentRequests.length > 0 ? (
                    <div className="space-y-2">
                      <Typography variant="overline" weight="bold" color="textTertiary">
                        SENT ({sentRequests.length})
                      </Typography>
                      {sentRequests.map((req) => {
                        const isRowBusy = busyActionId === req._id;
                        return (
                          <article
                            key={req._id}
                            className="flex flex-col justify-between gap-3 border p-3.5 sm:flex-row sm:items-center"
                            style={{
                              borderRadius: 'var(--token-semantic-radii-control)',
                              borderColor: 'var(--token-semantic-colors-border-subtle)',
                              backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                            }}
                          >
                            <div className="flex min-w-0 items-start gap-3">
                              <PersonAvatar
                                name={req.toName}
                                photoURL={req.toPhotoURL}
                                size="md"
                              />
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <p
                                    className="truncate text-sm font-bold"
                                    style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                                  >
                                    {req.toName}
                                  </p>
                                  <Badge variant="warning" size="sm">
                                    Pending
                                  </Badge>
                                </div>
                                {req.message ? (
                                  <p
                                    className="line-clamp-1 text-xs"
                                    style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                                  >
                                    {req.message}
                                  </p>
                                ) : null}
                                <p
                                  className="text-[11px]"
                                  style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                                >
                                  {req.createdAt ? `Sent ${formatShortDate(req.createdAt)}` : 'Sent'}
                                  {req.expiresAt
                                    ? ` · Expires ${formatShortDate(req.expiresAt)}`
                                    : ''}
                                </p>
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center justify-end">
                              <Button
                                variant="outline"
                                size="sm"
                                isLoading={isRowBusy && cancelRequestMutation.isPending}
                                onClick={() =>
                                  showConfirmDialog({
                                    title: 'Cancel request?',
                                    message: `Withdraw your pending friend request to ${req.toName}?`,
                                    confirmLabel: 'Cancel Request',
                                    destructive: true,
                                    onConfirm: () => {
                                      setBusyActionId(req._id);
                                      cancelRequestMutation.mutate(req._id);
                                    },
                                  })
                                }
                              >
                                Cancel
                              </Button>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              )
            ) : null}

            {/* TAB 3: TRIP INVITES */}
            {activeTab === 'invites' ? (
              invitesState === 'loading' ? (
                <SkeletonList label="Loading trip invites…" />
              ) : invitesState === 'unavailable' ? (
                <RetryErrorState
                  title="Could not load trip invites"
                  message="Please try again."
                  isRetrying={invitesQuery.isFetching}
                  onRetry={() => void invitesQuery.refetch()}
                />
              ) : invites.length === 0 ? (
                <EmptyState
                  compact
                  contained={false}
                  icon="mail"
                  title="No pending trip invites"
                  description="When a companion invites you to join a trip ledger, it will appear right here."
                  actionLabel="Join with Invite Code"
                  onAction={() => router.push('/trips/join')}
                />
              ) : (
                <div className="space-y-2.5">
                  {invites.map((invite, idx) => {
                    const inviteId = invite._id || invite.id || `invite-${idx}`;
                    const targetTripId = String(invite.tripId || '');
                    const inviterUid = String(invite.invitedBy || invite.fromUserId || '');
                    const canRespond = Boolean(targetTripId && inviterUid);
                    const isRowBusy = busyActionId === inviteId;
                    return (
                      <article
                        key={inviteId}
                        className="flex flex-col justify-between gap-3 border p-3.5 sm:flex-row sm:items-center"
                        style={{
                          borderRadius: 'var(--token-semantic-radii-control)',
                          borderColor: 'var(--token-semantic-colors-border-subtle)',
                          backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                        }}
                      >
                        <div className="flex min-w-0 items-start gap-3">
                          <span
                            className="grid h-10 w-10 shrink-0 place-items-center border"
                            style={{
                              borderRadius: 'var(--token-semantic-radii-control)',
                              borderColor: 'var(--token-semantic-colors-border-subtle)',
                              backgroundColor:
                                'var(--token-semantic-colors-interaction-primary-soft)',
                              color:
                                'var(--token-semantic-colors-interaction-primary-default)',
                            }}
                          >
                            <AppIcon name="map" size={17} />
                          </span>
                          <div className="min-w-0 space-y-0.5">
                            <p
                              className="truncate text-sm font-bold"
                              style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                            >
                              {invite.tripTitle || 'Shared Trip Invite'}
                            </p>
                            <p
                              className="truncate text-xs"
                              style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                            >
                              {[
                                invite.tripDestination || invite.destination,
                                invite.invitedByName || invite.fromName
                                  ? `Invited by ${invite.invitedByName || invite.fromName}`
                                  : null,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={isRowBusy || !canRespond}
                            onClick={() => {
                              if (!canRespond) return;
                              setBusyActionId(inviteId);
                              declineInviteMutation.mutate({
                                tripId: targetTripId,
                                inviterUid,
                              });
                            }}
                          >
                            Decline
                          </Button>
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={!canRespond}
                            isLoading={isRowBusy && acceptInviteMutation.isPending}
                            onClick={() => {
                              if (!canRespond) return;
                              setBusyActionId(inviteId);
                              acceptInviteMutation.mutate({
                                tripId: targetTripId,
                                inviterUid,
                              });
                            }}
                          >
                            Join Trip
                          </Button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )
            ) : null}
          </div>
        </section>

        {/* Right 4 Columns: People You Traveled With (Suggestions Rail) */}
        <aside className="min-w-0 lg:col-span-4">
          <Card variant="outlined" padding="md" className="space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <Typography variant="subtitle" weight="bold" color="textPrimary" truncate>
                  Suggested Companions
                </Typography>
                <Typography variant="caption" color="textSecondary" truncate>
                  People from your shared trips
                </Typography>
              </div>
              {!suggestionLoading && !suggestionUnavailable && visibleSuggestions.length > 0 ? (
                <Badge variant="neutral" size="sm">
                  {visibleSuggestions.length}
                </Badge>
              ) : null}
            </div>

            {suggestionUnavailable ? (
              <RetryErrorState
                title="Suggestions unavailable"
                message="Could not verify your travel circle. Please retry."
                onRetry={() => {
                  if (suggestionsState === 'unavailable') void suggestionsQuery.refetch();
                  if (friendsState === 'unavailable') void friendsQuery.refetch();
                  if (requestsState === 'unavailable') void requestsQuery.refetch();
                }}
                isRetrying={suggestionsQuery.isFetching || friendsQuery.isFetching || requestsQuery.isFetching}
              />
            ) : suggestionLoading ? (
              <SkeletonList label="Loading suggested companions…" rows={3} />
            ) : visibleSuggestions.length === 0 ? (
              <div
                className="border border-dashed px-3 py-6 text-center text-xs"
                style={{
                  borderRadius: 'var(--token-semantic-radii-control)',
                  borderColor: 'var(--token-semantic-colors-border-default)',
                  backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                  color: 'var(--token-semantic-colors-text-secondary)',
                }}
              >
                No new suggestions right now. Invite companions anytime using their email.
              </div>
            ) : (
              <div className="space-y-2">
                {visibleSuggestions.map((person) => {
                  const alreadyPending = pendingTargetIds.has(person.userId);
                  const isSendingThis = pendingSuggestionId === person.userId;

                  return (
                    <div
                      key={person.userId}
                      className="flex items-center justify-between gap-2.5 border p-2.5 transition-colors hover:bg-surface-muted"
                      style={{
                        borderRadius: 'var(--token-semantic-radii-control)',
                        borderColor: 'var(--token-semantic-colors-border-subtle)',
                        backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                      }}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <PersonAvatar
                          name={person.displayName}
                          photoURL={person.photoURL}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p
                            className="truncate text-xs font-bold"
                            style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                          >
                            {person.displayName}
                          </p>
                          <p
                            className="truncate text-[11px]"
                            style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                          >
                            {person.reason || 'Suggested companion'}
                          </p>
                        </div>
                      </div>

                      {alreadyPending ? (
                        <Badge variant="warning" size="sm">
                          Requested
                        </Badge>
                      ) : (
                        <Button
                          variant="outline"
                          size="sm"
                          isLoading={isSendingThis}
                          disabled={pendingSuggestionId !== null && !isSendingThis}
                          onClick={() => void handleConnectSuggestion(person)}
                          leftIcon={<AppIcon name="plus" size={12} />}
                        >
                          Add
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </aside>
      </div>

      {/* Add Friend Modal */}
      <Modal
        isOpen={inviteModalOpen}
        onClose={() => setInviteModalOpen(false)}
        title="Add Travel Companion"
        description="Send a connection request so you can add them to trips and track shared balances."
        size="md"
        footer={
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setInviteModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="add-friend-form"
              variant="primary"
              size="sm"
              isLoading={sendRequestMutation.isPending && pendingSuggestionId === null}
              leftIcon={<AppIcon name="send" size={14} />}
            >
              Send Request
            </Button>
          </div>
        }
      >
        <form
          id="add-friend-form"
          onSubmit={(e) => void handleInviteSubmit(e)}
          className="space-y-4"
        >
          <Input
            label="Companion Email *"
            type="email"
            placeholder="name@example.com"
            value={inviteEmail}
            onChangeText={setInviteEmail}
            required
          />

          <label
            htmlFor={inviteNoteId}
            className="flex flex-col gap-1.5 text-xs font-semibold"
            style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
          >
            Personal Note (Optional)
            <textarea
              id={inviteNoteId}
              rows={3}
              value={inviteMessage}
              onChange={(e) => setInviteMessage(e.target.value)}
              placeholder={DEFAULT_INVITE_MESSAGE}
              className="w-full border px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2"
              style={TEXTAREA_STYLE}
            />
          </label>
        </form>
      </Modal>
    </div>
  );
}// 'use client';

// import React, { useMemo, useState } from 'react';
// import { useRouter } from 'next/navigation';
// import { useDebounce } from '@/hooks/useDebounce';
// import {
//   useAcceptFriendRequest,
//   useBlockFriend,
//   useCheckFriendship,
//   useDeclineFriendRequest,
//   useFriendDetails,
//   useFriendSuggestions,
//   useFriends,
//   useMuteFriend,
//   useMyTripInvites,
//   usePendingRequests,
//   useRemoveFriend,
//   useRespondToTripInvite,
//   useSearchFriendUsers,
//   useSendFriendRequest,
//   useSendTripInvite,
// } from '@/hooks/useFriends';
// import { useMyTrips } from '@/hooks/useTrips';
// import { showToast } from '@/stores/toast.store';
// import { usePersonProfile } from '@/hooks/usePerson';
// import { formatCurrency, getInitials } from '@/lib/formatters';
// import { showConfirmDialog } from '@/stores/dialog.store';
// import { AppIcon } from '@/design-system/components/AppIcon';
// import { Badge } from '@/design-system/components/Badge';
// import { Button } from '@/design-system/components/Button';
// import { Card } from '@/design-system/components/Card';
// import { EmptyState, Skeleton } from '@/design-system/components/Feedback';
// import { GlassCard } from '@/design-system/components/GlassCard';
// import { Input } from '@/design-system/components/Input';
// import { Modal } from '@/design-system/components/Modal';
// import { SegmentedTabs } from '@/design-system/components/SegmentedControl';
// import { Typography } from '@/design-system/components/Typography';

// type FriendsTab = 'friends' | 'requests' | 'trip_invites' | 'discover';

// interface FriendEntry {
//   _id?: string;
//   userId?: string;
//   displayName?: string;
//   name?: string;
//   email?: string;
//   username?: string;
//   netBalance?: number;
// }

// interface SearchUserEntry {
//   _id?: string;
//   userId?: string;
//   displayName?: string;
//   name?: string;
//   email?: string;
//   username?: string;
// }

// export function FriendsClient() {
//   const router = useRouter();
//   const [activeTab, setActiveTab] = useState<FriendsTab>('friends');
//   const [selectedUserId, setSelectedUserId] = useState<string>('');
//   const [searchQuery, setSearchQuery] = useState<string>('');
//   const [requestTarget, setRequestTarget] = useState<{ userId: string; name: string } | null>(
//     null,
//   );
//   const [requestMessage, setRequestMessage] = useState<string>('');
//   const [mutedIds, setMutedIds] = useState<Record<string, boolean>>({});
//   const [inviteModalOpen, setInviteModalOpen] = useState(false);
//   const [inviteTripId, setInviteTripId] = useState('');
//   const [inviteMessage, setInviteMessage] = useState('');

//   const debouncedSearch = useDebounce(searchQuery, 350);

//   const { data: friendsRaw, isLoading: friendsLoading } = useFriends(
//     activeTab === 'friends' && debouncedSearch ? debouncedSearch : undefined,
//   );
//   const { data: requestsRaw, isLoading: requestsLoading } = usePendingRequests();
//   const { data: tripInvites = [], isLoading: tripInvitesLoading } = useMyTripInvites();
//   const { data: tripsPages } = useMyTrips();
//   const myTrips = useMemo(
//     () => tripsPages?.pages.flatMap((p) => p?.trips ?? []) ?? [],
//     [tripsPages],
//   );
//   const { data: suggestionsRaw } = useFriendSuggestions({
//     enabled: activeTab === 'discover',
//   });
//   const { data: searchResultsRaw, isLoading: searchLoading } = useSearchFriendUsers(
//     activeTab === 'discover' ? debouncedSearch : '',
//   );

//   const sendRequest = useSendFriendRequest();
//   const acceptRequest = useAcceptFriendRequest();
//   const declineRequest = useDeclineFriendRequest();
//   const removeFriend = useRemoveFriend();
//   const blockFriend = useBlockFriend();
//   const muteFriend = useMuteFriend();
//   const sendTripInvite = useSendTripInvite();
//   const respondToTripInvite = useRespondToTripInvite();

//   const friends = useMemo<FriendEntry[]>(
//     () => (Array.isArray(friendsRaw) ? (friendsRaw as FriendEntry[]) : []),
//     [friendsRaw],
//   );
//   const requests = requestsRaw || [];
//   const suggestions = useMemo<SearchUserEntry[]>(
//     () => (Array.isArray(suggestionsRaw) ? (suggestionsRaw as SearchUserEntry[]) : []),
//     [suggestionsRaw],
//   );
//   const searchResults = useMemo<SearchUserEntry[]>(
//     () => (Array.isArray(searchResultsRaw) ? (searchResultsRaw as SearchUserEntry[]) : []),
//     [searchResultsRaw],
//   );

//   const effectiveSelectedId =
//     selectedUserId || friends[0]?.userId || friends[0]?._id || '';

//   const { data: selectedPersonRaw } = usePersonProfile(effectiveSelectedId);
//   const { data: friendshipCheck } = useCheckFriendship(effectiveSelectedId);
//   const { data: friendDetailsRaw } = useFriendDetails(effectiveSelectedId);
//   const friendDetails = friendDetailsRaw as
//     | { recentSharedTrips?: Array<{ _id?: string; title?: string }>; isMuted?: boolean }
//     | null
//     | undefined;
//   const isMuted = mutedIds[effectiveSelectedId] ?? Boolean(friendDetails?.isMuted);
//   const selectedPerson = selectedPersonRaw as
//     | {
//         user?: { displayName?: string; email?: string; bio?: string };
//         stats?: { netBalance?: number; sharedTripsCount?: number; sharedExpensesCount?: number };
//       }
//     | undefined;

//   const handleSendRequest = (e: React.FormEvent) => {
//     e.preventDefault();
//     if (!requestTarget) return;
//     sendRequest.mutate(
//       { toUserId: requestTarget.userId, message: requestMessage.trim() || undefined },
//       {
//         onSuccess: () => {
//           setRequestTarget(null);
//           setRequestMessage('');
//         },
//       },
//     );
//   };

//   const handleRemoveFriend = (friendId: string, name: string) => {
//     showConfirmDialog({
//       title: 'Remove Friend?',
//       message: `Remove ${name} from your companion network?`,
//       confirmLabel: 'Remove',
//       destructive: true,
//       onConfirm: () => {
//         removeFriend.mutate(friendId, {
//           onSuccess: () => {
//             if (selectedUserId === friendId) setSelectedUserId('');
//           },
//         });
//       },
//     });
//   };

//   const handleBlockFriend = (friendId: string, name: string) => {
//     showConfirmDialog({
//       title: `Block ${name}?`,
//       message: `Block ${name} from sending requests or invitations to you?`,
//       confirmLabel: 'Block User',
//       destructive: true,
//       onConfirm: () => {
//         blockFriend.mutate(friendId, {
//           onSuccess: () => {
//             if (selectedUserId === friendId) setSelectedUserId('');
//           },
//         });
//       },
//     });
//   };

//   const handleToggleMute = (friendId: string) => {
//     const nextMute = !isMuted;
//     muteFriend.mutate(
//       { friendUserId: friendId, mute: nextMute },
//       {
//         onSuccess: () => {
//           setMutedIds((prev) => ({ ...prev, [friendId]: nextMute }));
//         },
//       },
//     );
//   };

//   const handleSendTripInvite = (e: React.FormEvent) => {
//     e.preventDefault();
//     if (!effectiveSelectedId || !inviteTripId) {
//       showToast.warning('Select Trip', 'Choose a trip to invite your friend into.');
//       return;
//     }
//     sendTripInvite.mutate(
//       {
//         tripId: inviteTripId,
//         friendUids: [effectiveSelectedId],
//         message: inviteMessage.trim() || undefined,
//       },
//       {
//         onSuccess: () => {
//           setInviteModalOpen(false);
//           setInviteTripId('');
//           setInviteMessage('');
//         },
//       },
//     );
//   };

//   return (
//     <div className="mx-auto max-w-6xl space-y-6">
//       <div className="flex flex-wrap items-center justify-between gap-3">
//         <div>
//           <Typography variant="h1" weight="bold" color="textPrimary">
//             Travel Companions & Friends
//           </Typography>
//           <Typography variant="caption" color="textSecondary">
//             Connect with co-travelers, view shared ledgers, and manage requests.
//           </Typography>
//         </div>

//         <Button
//           variant="outline"
//           size="sm"
//           onClick={() => router.push('/requests')}
//           leftIcon={<AppIcon name="mail" size={16} />}
//         >
//           Trip Invites
//         </Button>
//       </div>

//       <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
//         {/* Left Rail */}
//         <div className="space-y-4 lg:col-span-5">
//           <SegmentedTabs<FriendsTab>
//             tabs={[
//               { key: 'friends', label: `Friends (${friends.length})` },
//               { key: 'requests', label: `Requests (${requests.length})` },
//               { key: 'trip_invites', label: `Trip Invites (${tripInvites.length})` },
//               { key: 'discover', label: 'Find People' },
//             ]}
//             activeKey={activeTab}
//             onChange={setActiveTab}
//           />

//           <Input
//             placeholder={
//               activeTab === 'discover'
//                 ? 'Search users by name, username, or email...'
//                 : 'Filter friends...'
//             }
//             value={searchQuery}
//             onChangeText={setSearchQuery}
//           />

//           {activeTab === 'friends' && (
//             friendsLoading && friends.length === 0 ? (
//               <div className="space-y-2">
//                 <Skeleton height={76} />
//                 <Skeleton height={76} />
//               </div>
//             ) : friends.length === 0 ? (
//               <Card variant="outlined" padding="lg">
//                 <EmptyState
//                   icon="users"
//                   title="No Friends Added"
//                   description="Find companions you travel with to track shared expenses effortlessly."
//                   actionLabel="Find People"
//                   onAction={() => setActiveTab('discover')}
//                 />
//               </Card>
//             ) : (
//               <div className="space-y-2.5">
//                 {friends.map((friend) => {
//                   const id = friend.userId || friend._id || '';
//                   const name = friend.displayName || friend.name || 'Traveler';
//                   const active = id === effectiveSelectedId;
//                   return (
//                     <Card key={id} variant="outlined" padding="sm">
//                       <button
//                         type="button"
//                         onClick={() => setSelectedUserId(id)}
//                         className="flex w-full items-center justify-between gap-3 rounded-xl p-2 text-left"
//                         style={{
//                           backgroundColor: active
//                             ? 'var(--token-semantic-colors-accent-soft)'
//                             : 'transparent',
//                         }}
//                       >
//                         <div className="flex items-center gap-3">
//                           <span
//                             className="flex h-10 w-10 items-center justify-center rounded-full text-xs font-bold"
//                             style={{
//                               backgroundColor: 'var(--token-semantic-colors-surface-muted)',
//                               color: 'var(--token-semantic-colors-text-primary)',
//                             }}
//                           >
//                             {getInitials(name)}
//                           </span>
//                           <div>
//                             <Typography variant="body" weight="semibold" color="textPrimary">
//                               {name}
//                             </Typography>
//                             {friend.email && (
//                               <Typography variant="caption" color="textSecondary">
//                                 {friend.email}
//                               </Typography>
//                             )}
//                           </div>
//                         </div>

//                         <AppIcon
//                           name="chevron-right"
//                           size={16}
//                           color="var(--token-semantic-colors-text-tertiary)"
//                         />
//                       </button>
//                     </Card>
//                   );
//                 })}
//               </div>
//             )
//           )}

//           {activeTab === 'requests' && (
//             requestsLoading && requests.length === 0 ? (
//               <Skeleton height={120} />
//             ) : requests.length === 0 ? (
//               <Card variant="outlined" padding="lg">
//                 <EmptyState
//                   icon="user-plus"
//                   title="No Pending Requests"
//                   description="Incoming companion requests will appear here."
//                 />
//               </Card>
//             ) : (
//               <div className="space-y-2.5">
//                 {requests.map((req) => (
//                   <Card key={req._id} variant="outlined" padding="md" className="space-y-2.5">
//                     <div className="flex items-center justify-between gap-2">
//                       <div>
//                         <Typography variant="body" weight="bold" color="textPrimary">
//                           {req.fromName || 'Traveler'}
//                         </Typography>
//                         {req.message && (
//                           <Typography variant="caption" color="textSecondary">
//                             &ldquo;{req.message}&rdquo;
//                           </Typography>
//                         )}
//                       </div>
//                       <Badge variant="info" size="sm">
//                         Pending
//                       </Badge>
//                     </div>
//                     <div className="flex justify-end gap-2">
//                       <Button
//                         variant="outline"
//                         size="sm"
//                         onClick={() => declineRequest.mutate(req._id)}
//                       >
//                         Decline
//                       </Button>
//                       <Button
//                         variant="primary"
//                         size="sm"
//                         onClick={() => acceptRequest.mutate(req._id)}
//                       >
//                         Accept
//                       </Button>
//                     </div>
//                   </Card>
//                 ))}
//               </div>
//             )
//           )}

//           {activeTab === 'trip_invites' && (
//             tripInvitesLoading && tripInvites.length === 0 ? (
//               <Skeleton height={120} />
//             ) : tripInvites.length === 0 ? (
//               <Card variant="outlined" padding="lg">
//                 <EmptyState
//                   icon="mail"
//                   title="No Trip Invites"
//                   description="Direct trip invitations from your friends will appear here."
//                 />
//               </Card>
//             ) : (
//               <div className="space-y-2.5">
//                 {tripInvites.map((inv, idx) => {
//                   const invTripId = String(inv.tripId || '');
//                   const inviterUid = String(inv.inviterUid || inv.fromUserId || '');
//                   const tripTitle = String(inv.tripTitle || inv.title || 'Trip Invitation');
//                   const inviterName = String(inv.inviterName || inv.fromName || 'Friend');
//                   return (
//                     <Card
//                       key={`${invTripId}-${inviterUid}-${idx}`}
//                       variant="outlined"
//                       padding="md"
//                       className="space-y-2.5"
//                     >
//                       <div>
//                         <Typography variant="body" weight="bold" color="textPrimary">
//                           {tripTitle}
//                         </Typography>
//                         <Typography variant="caption" color="textSecondary">
//                           Invited by {inviterName}
//                         </Typography>
//                         {typeof inv.message === 'string' && inv.message ? (
//                           <Typography variant="caption" color="textSecondary">
//                             &ldquo;{inv.message}&rdquo;
//                           </Typography>
//                         ) : null}
//                       </div>
//                       {invTripId && inviterUid ? (
//                         <div className="flex flex-wrap justify-end gap-2">
//                           <Button
//                             variant="outline"
//                             size="sm"
//                             onClick={() =>
//                               respondToTripInvite.mutate({
//                                 tripId: invTripId,
//                                 inviterUid,
//                                 response: 'declined',
//                               })
//                             }
//                           >
//                             Decline
//                           </Button>
//                           <Button
//                             variant="outline"
//                             size="sm"
//                             onClick={() =>
//                               respondToTripInvite.mutate({
//                                 tripId: invTripId,
//                                 inviterUid,
//                                 response: 'maybe',
//                               })
//                             }
//                           >
//                             Maybe
//                           </Button>
//                           <Button
//                             variant="primary"
//                             size="sm"
//                             onClick={() =>
//                               respondToTripInvite.mutate({
//                                 tripId: invTripId,
//                                 inviterUid,
//                                 response: 'going',
//                               })
//                             }
//                           >
//                             Going
//                           </Button>
//                         </div>
//                       ) : null}
//                     </Card>
//                   );
//                 })}
//               </div>
//             )
//           )}

//           {activeTab === 'discover' && (
//             <div className="space-y-3">
//               {searchLoading && debouncedSearch.length >= 2 && <Skeleton height={88} />}

//               {(debouncedSearch.length >= 2 ? searchResults : suggestions).map((candidate, idx) => {
//                 const cid = candidate.userId || candidate._id || String(idx);
//                 const cname = candidate.displayName || candidate.name || 'Traveler';
//                 return (
//                   <Card key={cid} variant="outlined" padding="md">
//                     <div className="flex items-center justify-between gap-3">
//                       <div>
//                         <Typography variant="body" weight="semibold" color="textPrimary">
//                           {cname}
//                         </Typography>
//                         {candidate.email && (
//                           <Typography variant="caption" color="textSecondary">
//                             {candidate.email}
//                           </Typography>
//                         )}
//                       </div>
//                       <Button
//                         variant="primary"
//                         size="sm"
//                         onClick={() => setRequestTarget({ userId: cid, name: cname })}
//                       >
//                         Add Friend
//                       </Button>
//                     </div>
//                   </Card>
//                 );
//               })}

//               {!searchLoading &&
//                 (debouncedSearch.length >= 2 ? searchResults : suggestions).length === 0 && (
//                   <Card variant="outlined" padding="lg">
//                     <EmptyState
//                       icon="search"
//                       title="Search Travelers"
//                       description="Type at least 2 characters to search users, or explore suggested companions."
//                     />
//                   </Card>
//                 )}
//             </div>
//           )}
//         </div>

//         {/* Right Detail Panel */}
//         <div className="lg:col-span-7">
//           {!effectiveSelectedId ? (
//             <Card variant="outlined" padding="lg">
//               <EmptyState
//                 icon="users"
//                 title="Select a Companion"
//                 description="Choose any friend from the list to inspect shared expenses, trips, and settlement options."
//               />
//             </Card>
//           ) : (
//             <GlassCard variant="prominent" padding="lg">
//               <div className="space-y-5">
//                 <div className="flex flex-wrap items-center justify-between gap-4">
//                   <div className="flex items-center gap-3">
//                     <span
//                       className="flex h-12 w-12 items-center justify-center rounded-full text-sm font-bold"
//                       style={{
//                         backgroundColor: 'var(--token-semantic-colors-accent-soft)',
//                         color: 'var(--token-semantic-colors-accent)',
//                       }}
//                     >
//                       {getInitials(selectedPerson?.user?.displayName || 'Companion')}
//                     </span>
//                     <div>
//                       <Typography variant="h2" weight="bold" color="textPrimary">
//                         {selectedPerson?.user?.displayName || 'Loading companion...'}
//                       </Typography>
//                       {selectedPerson?.user?.email && (
//                         <Typography variant="caption" color="textSecondary">
//                           {selectedPerson.user.email}
//                         </Typography>
//                       )}
//                     </div>
//                   </div>

//                   <div className="flex flex-wrap gap-2">
//                     <Button
//                       variant="primary"
//                       size="sm"
//                       onClick={() => router.push(`/person/${effectiveSelectedId}`)}
//                     >
//                       Open Full Ledger
//                     </Button>
//                     <Button
//                       variant="outline"
//                       size="sm"
//                       onClick={() => setInviteModalOpen(true)}
//                     >
//                       Invite to Trip
//                     </Button>
//                     <Button
//                       variant="outline"
//                       size="sm"
//                       isLoading={muteFriend.isPending}
//                       onClick={() => handleToggleMute(effectiveSelectedId)}
//                     >
//                       {isMuted ? 'Unmute' : 'Mute'}
//                     </Button>
//                     <Button
//                       variant="outline"
//                       size="sm"
//                       isLoading={blockFriend.isPending}
//                       onClick={() =>
//                         handleBlockFriend(
//                           effectiveSelectedId,
//                           selectedPerson?.user?.displayName || 'Companion',
//                         )
//                       }
//                     >
//                       Block
//                     </Button>
//                     <Button
//                       variant="danger"
//                       size="sm"
//                       onClick={() =>
//                         handleRemoveFriend(
//                           effectiveSelectedId,
//                           selectedPerson?.user?.displayName || 'Companion',
//                         )
//                       }
//                     >
//                       Remove
//                     </Button>
//                   </div>
//                 </div>

//                 {(friendshipCheck?.areFriends || friendshipCheck?.isFriend) && (
//                   <div className="flex flex-wrap items-center gap-2">
//                     <Badge variant="success" size="sm">
//                       Verified Friend
//                     </Badge>
//                     {isMuted && (
//                       <Badge variant="warning" size="sm">
//                         Muted
//                       </Badge>
//                     )}
//                     {Array.isArray(friendDetails?.recentSharedTrips) &&
//                       friendDetails.recentSharedTrips.length > 0 && (
//                         <Badge variant="neutral" size="sm">
//                           {friendDetails.recentSharedTrips.length} recent trip(s)
//                         </Badge>
//                       )}
//                   </div>
//                 )}

//                 {selectedPerson?.stats && (
//                   <div className="grid grid-cols-3 gap-3 tabular-nums">
//                     <Card variant="outlined" padding="sm">
//                       <Typography variant="caption" color="textSecondary">
//                         NET BALANCE
//                       </Typography>
//                       <p
//                         className="mt-1 text-lg font-bold"
//                         style={{
//                           color:
//                             (selectedPerson.stats.netBalance ?? 0) >= 0
//                               ? 'var(--token-semantic-colors-positive)'
//                               : 'var(--token-semantic-colors-negative)',
//                         }}
//                       >
//                         {formatCurrency(selectedPerson.stats.netBalance ?? 0, 'INR')}
//                       </p>
//                     </Card>
//                     <Card variant="outlined" padding="sm">
//                       <Typography variant="caption" color="textSecondary">
//                         SHARED TRIPS
//                       </Typography>
//                       <Typography variant="h3" weight="bold" color="textPrimary" className="mt-1">
//                         {selectedPerson.stats.sharedTripsCount ?? 0}
//                       </Typography>
//                     </Card>
//                     <Card variant="outlined" padding="sm">
//                       <Typography variant="caption" color="textSecondary">
//                         SHARED EXPENSES
//                       </Typography>
//                       <Typography variant="h3" weight="bold" color="textPrimary" className="mt-1">
//                         {selectedPerson.stats.sharedExpensesCount ?? 0}
//                       </Typography>
//                     </Card>
//                   </div>
//                 )}
//               </div>
//             </GlassCard>
//           )}
//         </div>
//       </div>

//       {/* Send Request Modal */}
//       <Modal
//         isOpen={Boolean(requestTarget)}
//         onClose={() => setRequestTarget(null)}
//         title={`Add ${requestTarget?.name || 'Companion'}`}
//         description="Optionally include a short note with your friend request."
//       >
//         <form onSubmit={handleSendRequest} className="space-y-4">
//           <Input
//             label="Note (Optional)"
//             placeholder="Hey! Adding you from our Goa trip."
//             value={requestMessage}
//             onChangeText={setRequestMessage}
//           />
//           <div className="flex justify-end gap-2">
//             <Button type="button" variant="outline" onClick={() => setRequestTarget(null)}>
//               Cancel
//             </Button>
//             <Button type="submit" variant="primary" isLoading={sendRequest.isPending}>
//               Send Request
//             </Button>
//           </div>
//         </form>
//       </Modal>
//       {/* Send Trip Invite Modal */}
//       <Modal
//         isOpen={inviteModalOpen}
//         onClose={() => setInviteModalOpen(false)}
//         title={`Invite ${selectedPerson?.user?.displayName || 'Friend'} to Trip`}
//         description="Send an instant trip RSVP invite to your friend."
//       >
//         <form onSubmit={handleSendTripInvite} className="space-y-4">
//           <div className="space-y-1.5">
//             <label className="block text-xs font-semibold text-text-secondary">
//               Select Trip *
//             </label>
//             <select
//               value={inviteTripId}
//               onChange={(e) => setInviteTripId(e.target.value)}
//               className="w-full rounded-xl border px-3 py-2 text-sm"
//               style={{
//                 borderColor: 'var(--token-semantic-colors-border-default)',
//                 backgroundColor: 'var(--token-semantic-colors-surface-base)',
//                 color: 'var(--token-semantic-colors-text-primary)',
//               }}
//             >
//               <option value="">Choose a trip...</option>
//               {myTrips.map((tr) => (
//                 <option key={tr._id || tr.id} value={tr._id || tr.id}>
//                   {tr.title}
//                 </option>
//               ))}
//             </select>
//           </div>
//           <Input
//             label="Message (Optional)"
//             placeholder="Join us for this weekend getaway!"
//             value={inviteMessage}
//             onChangeText={setInviteMessage}
//           />
//           <div className="flex justify-end gap-2">
//             <Button type="button" variant="outline" onClick={() => setInviteModalOpen(false)}>
//               Cancel
//             </Button>
//             <Button type="submit" variant="primary" isLoading={sendTripInvite.isPending}>
//               Send Trip Invite
//             </Button>
//           </div>
//         </form>
//       </Modal>
//     </div>
//   );
// }
