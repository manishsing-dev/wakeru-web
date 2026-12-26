'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { TripInvitationItem } from '@/api/invitations';
import { joinRequestsApi } from '@/api/joinRequests';
import { useDebounce } from '@/hooks/useDebounce';
import {
  useAcceptInvitation,
  useCancelInvitation,
  useDeclineInvitation,
  useInvitation,
  usePendingInvitations,
  useSendInvitation,
  useSentInvitations,
} from '@/hooks/useInvitations';
import { refreshResolvedJoinRequest, useAdminJoinRequests } from '@/hooks/useJoinRequests';
import { joinRequesterName } from '@/lib/joinRequester';
import { useMyTrips } from '@/hooks/useTrips';
import { useSearchUsers } from '@/hooks/useUsers';
import { formatDateRange } from '@/lib/formatters';
import { showConfirmDialog } from '@/stores/dialog.store';
import { showToast } from '@/stores/toast.store';
import type { ITrip } from '@/types/trip.types';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import {
  EmptyState,
  RetryErrorState,
  Skeleton,
} from '@/design-system/components/Feedback';
import { GlassCard } from '@/design-system/components/GlassCard';
import { Input } from '@/design-system/components/Input';
import { Modal } from '@/design-system/components/Modal';
import { Avatar } from '@/design-system/components/Primitives';
import { SegmentedTabs } from '@/design-system/components/SegmentedControl';
import { Typography } from '@/design-system/components/Typography';

export type InviteTab = 'received' | 'sent' | 'join_requests';

export function InvitationsClient({
  initialTab = 'received',
}: {
  initialTab?: InviteTab;
} = {}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<InviteTab>(initialTab);
  const [selectedInviteId, setSelectedInviteId] = useState('');
  const [sendModalOpen, setSendModalOpen] = useState(false);
  const [selectedTripId, setSelectedTripId] = useState('');
  const [recipientQuery, setRecipientQuery] = useState('');
  const [selectedRecipientId, setSelectedRecipientId] = useState('');
  const [inviteMessage, setInviteMessage] = useState('');
  const debouncedQuery = useDebounce(recipientQuery, 300);

  const {
    data: invitations = [],
    isLoading,
    isError,
    error,
    isFetching,
    refetch,
  } = usePendingInvitations();
  const {
    data: sentInvitations = [],
    isLoading: sentLoading,
    refetch: refetchSent,
  } = useSentInvitations();
  const {
    data: adminJoinRequests = [],
    isLoading: joinRequestsLoading,
    isError: joinRequestsError,
    refetch: refetchJoinRequests,
  } = useAdminJoinRequests();
  const { data: selectedInviteDetail, isLoading: detailLoading } =
    useInvitation(selectedInviteId);
  const { data: tripsPages } = useMyTrips();
  const { data: searchedUsers = [], isFetching: searchFetching, isLoading: searchLoading,
    isError: searchFailed, refetch: retrySearch } = useSearchUsers(debouncedQuery, 0);
  const currentQuery = recipientQuery.trim();
  const waitingForSearch = currentQuery.length >= 2 && (debouncedQuery.trim() !== currentQuery || searchFetching || searchLoading);
  const mayChooseRecipient = currentQuery.length >= 2 && !waitingForSearch && !searchFailed;
  const selectedRecipientValid = mayChooseRecipient && Boolean(selectedRecipientId) && searchedUsers.some(user =>
    (user.firebaseUid || user._id || user.id) === selectedRecipientId);


  const { mutate: acceptInv, isPending: isAccepting } = useAcceptInvitation();
  const { mutate: declineInv, isPending: isDeclining } = useDeclineInvitation();
  const { mutateAsync: cancelInv, isPending: isCancelling } =
    useCancelInvitation();
  const { mutateAsync: sendInv, isPending: isSending } = useSendInvitation();
  const { mutate: approveJoin, isPending: isApprovingJoin } = useMutation({
    mutationFn: ({ tripId, requestId }: { tripId: string; requestId: string }) =>
      joinRequestsApi.approve(tripId, requestId),
    onSuccess: async (_response, {tripId, requestId}) => {
      await refreshResolvedJoinRequest(queryClient, tripId, requestId);
      showToast.success('Approved', 'Traveler added to trip members.');
    },
    onError: (err) => {
      showToast.fromError(err, 'Could not approve join request');
    },
  });
  const { mutate: rejectJoin, isPending: isRejectingJoin } = useMutation({
    mutationFn: ({ tripId, requestId }: { tripId: string; requestId: string }) =>
      joinRequestsApi.reject(tripId, requestId),
    onSuccess: async (_response, {tripId, requestId}) => {
      await refreshResolvedJoinRequest(queryClient, tripId, requestId);
      showToast.info('Declined', 'Join request declined.');
    },
    onError: (err) => {
      showToast.fromError(err, 'Could not decline join request');
    },
  });

  const isResponding = isAccepting || isDeclining;

  const trips = useMemo<ITrip[]>(
    () => tripsPages?.pages.flatMap((p) => p?.trips || []) ?? [],
    [tripsPages],
  );
  const pendingInvites = invitations.filter((i) => i.status === 'pending');

  const handleAction = (
    invitationId: string,
    action: 'accept' | 'decline',
    tripId?: string,
  ) => {
    const run = () => {
      if (action === 'accept') {
        acceptInv(invitationId, {
          onSuccess: () => {
            showToast.success(
              'Trip Joined Successfully',
              'You are now part of this expedition.',
            );
            setSelectedInviteId('');
            if (tripId) {
              router.push(`/trips/${tripId}`);
            }
          },
          onError: (err) => {
            showToast.fromError(err, 'Failed to accept invitation');
          },
        });
      } else {
        declineInv(invitationId, {
          onSuccess: () => {
            showToast.info('Invitation Declined', 'Removed from pending list.');
            setSelectedInviteId('');
          },
          onError: (err) => {
            showToast.fromError(err, 'Failed to decline invitation');
          },
        });
      }
    };

    if (action === 'decline') {
      showConfirmDialog({
        title: 'Decline Invitation',
        message: 'Are you sure you want to decline this trip invitation?',
        confirmLabel: 'Decline',
        destructive: true,
        onConfirm: run,
      });
      return;
    }

    run();
  };

  const handleSendInvitation = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetTrip = selectedTripId || trips[0]?._id || '';
    if (!targetTrip) {
      showToast.warning('Select a Trip', 'Choose a trip before sending an invitation.');
      return;
    }
    if (!selectedRecipientValid) {
      showToast.warning('Select a User', 'Search and pick a traveler to invite.');
      return;
    }
    try {
      await sendInv({
        tripId: targetTrip,
        toUserId: selectedRecipientId,
        ...(inviteMessage.trim() ? { message: inviteMessage.trim() } : {}),
      });
      setSendModalOpen(false);
      setRecipientQuery('');
      setSelectedRecipientId('');
      setInviteMessage('');
      setActiveTab('sent');
      showToast.success('Invitation Sent', 'Trip invite delivered.');
    } catch (err) {
      showToast.fromError(err, 'Could not send invitation');
    }
  };

  const handleCancelSent = (inv: TripInvitationItem) => {
    showConfirmDialog({
      title: 'Cancel Invitation',
      message: 'Revoke this pending trip invitation?',
      confirmLabel: 'Cancel Invite',
      destructive: true,
      onConfirm: () => {
        void cancelInv(inv._id).catch((err) =>
          showToast.fromError(err, 'Could not cancel invitation'),
        );
      },
    });
  };

  return (
    <div className="mx-auto w-full max-w-4xl space-y-4 lg:flex lg:h-[calc(100dvh-7.5rem)] lg:flex-col lg:overflow-hidden">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => router.back()}
            leftIcon={<AppIcon name="arrow-left" size={18} />}
          >
            Back
          </Button>
          <div>
            <Typography variant="h1" weight="bold" color="textPrimary">
              Invitations &amp; Requests
            </Typography>
            <Typography variant="bodySm" color="textSecondary">
              Manage received trip invites, sent invites, and join requests in one place.
            </Typography>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              if (!selectedTripId && trips[0]?._id) {
                setSelectedTripId(trips[0]._id);
              }
              setSendModalOpen(true);
            }}
            leftIcon={<AppIcon name="user-plus" size={16} />}
          >
            Send Invite
          </Button>
          <Button
            variant="outline"
            size="sm"
            loading={isFetching}
            onClick={() => {
              void refetch();
              void refetchSent();
              void refetchJoinRequests();
            }}
            leftIcon={<AppIcon name="refresh-cw" size={16} />}
          >
            Refresh
          </Button>
        </div>
      </div>

      <div className="shrink-0">
        <SegmentedTabs<InviteTab>
          tabs={[
            { key: 'received', label: 'Received', count: pendingInvites.length },
            { key: 'sent', label: 'Sent', count: sentInvitations.length },
            {
              key: 'join_requests',
              label: 'Join Requests',
              count: adminJoinRequests.length,
            },
          ]}
          activeKey={activeTab}
          onChange={setActiveTab}
          size="sm"
        />
      </div>

      <div className="min-w-0 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1">
        {activeTab === 'received' ? (
        isLoading ? (
          <div className="space-y-3">
            <Skeleton height={116} />
            <Skeleton height={116} />
          </div>
        ) : isError ? (
          <RetryErrorState
            title="Unable to load invitations"
            message={
              error instanceof Error
                ? error.message
                : 'Please try again in a moment.'
            }
            onRetry={() => void refetch()}
          />
        ) : pendingInvites.length === 0 ? (
          <EmptyState
            icon="mail"
            title="No pending invitations"
            description="When a friend invites you to collaborate on a trip, it will show up here."
            actionLabel="Join with Invite Code"
            onAction={() => router.push('/trips/join')}
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {pendingInvites.map((inv) => {
              const tripRef =
                typeof inv.tripId === 'object' && inv.tripId !== null
                  ? inv.tripId
                  : undefined;
              const tripId =
                typeof inv.tripId === 'string' ? inv.tripId : tripRef?._id;
              const inviterName =
                inv.fromUser?.displayName ||
                inv.fromUser?.name ||
                'Travel Organizer';
              const inviterPhoto = inv.fromUser?.photoURL;
              const tripTitle = inv.tripTitle || tripRef?.title || tripRef?.name || 'Untitled Trip';

              return (
                <GlassCard key={inv._id} padding="lg" className="space-y-4">
                  <div className="flex items-start gap-3">
                    <Avatar
                      url={inviterPhoto}
                      fallback={inviterName.charAt(0).toUpperCase()}
                      size="md"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <Typography variant="subtitle" weight="bold" color="textPrimary">
                        {tripTitle}
                      </Typography>
                      <Typography variant="caption" color="textSecondary">
                        Invited by {inviterName}
                      </Typography>
                      {tripRef?.destination ? (
                        <Typography variant="caption" color="textTertiary">
                          {tripRef.destination}
                        </Typography>
                      ) : null}
                      {inv.createdAt ? (
                        <Typography variant="caption" color="textTertiary">
                          Sent {formatDateRange(inv.createdAt, inv.expiresAt)}
                        </Typography>
                      ) : null}
                      {inv.message ? (
                        <Typography variant="caption" color="textPrimary">
                          &ldquo;{inv.message}&rdquo;
                        </Typography>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={isResponding}
                      loading={isAccepting}
                      onClick={() => handleAction(inv._id, 'accept', tripId)}
                      leftIcon={<AppIcon name="check" size={16} />}
                    >
                      Accept &amp; Join
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={isResponding}
                      onClick={() => handleAction(inv._id, 'decline', tripId)}
                    >
                      Decline
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setSelectedInviteId(inv._id)}
                    >
                      Details
                    </Button>
                  </div>
                </GlassCard>
              );
            })}
          </div>
        )
      ) : activeTab === 'sent' ? (
        sentLoading ? (
          <div className="space-y-3">
            <Skeleton height={96} />
          </div>
        ) : sentInvitations.length === 0 ? (
          <EmptyState
            icon="send"
            title="No sent invitations"
            description="Send a direct invitation to add a friend to one of your trips."
            actionLabel="Send Invite"
            onAction={() => setSendModalOpen(true)}
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {sentInvitations.map((inv) => {
              const tripRef =
                typeof inv.tripId === 'object' && inv.tripId !== null
                  ? inv.tripId
                  : undefined;
              const resolvedTripTitle =
                inv.tripTitle || tripRef?.title || tripRef?.name || 'Untitled Trip';
              const resolvedRecipient =
                inv.toName ||
                inv.toUser?.displayName ||
                inv.toEmail ||
                inv.toUser?.email ||
                inv.email ||
                'Invited Traveler';
              return (
                <GlassCard key={inv._id} padding="md" className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <Typography variant="subtitle" weight="bold" color="textPrimary">
                        {resolvedTripTitle}
                      </Typography>
                      <Typography variant="caption" color="textSecondary">
                        To: {resolvedRecipient}
                      </Typography>
                    </div>
                    <Badge variant="neutral" size="sm" label={inv.status} />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setSelectedInviteId(inv._id)}
                    >
                      Details
                    </Button>
                    {inv.status === 'pending' ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        loading={isCancelling}
                        onClick={() => handleCancelSent(inv)}
                      >
                        Cancel Invite
                      </Button>
                    ) : null}
                  </div>
                </GlassCard>
              );
            })}
          </div>
        )
      ) : joinRequestsError ? (
        <RetryErrorState title="Could not load join requests" message="Pending requests are unavailable." onRetry={()=>void refetchJoinRequests()} />
      ) : joinRequestsLoading ? (
        <div className="space-y-3">
          <Skeleton height={96} />
        </div>
      ) : adminJoinRequests.length === 0 ? (
        <EmptyState
          icon="users"
          title="No pending join requests"
          description="Requests from travelers using your trip invite codes will appear here for approval."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {adminJoinRequests.map((req) => {
            const reqExt = req as typeof req & {
              tripTitle?: string;
              userName?: string;
              message?: string;
            };
            const rawTrip = req.tripId as unknown;
            const resolvedTripId =
              typeof rawTrip === 'object' && rawTrip !== null && '_id' in rawTrip
                ? String((rawTrip as { _id: string })._id)
                : String(req.tripId || '');
            const tripName =
              reqExt.tripTitle ||
              (typeof rawTrip === 'object' && rawTrip !== null && 'title' in rawTrip
                ? String((rawTrip as { title?: string }).title || 'Shared Trip')
                : 'Shared Trip');
            const requesterName =
              joinRequesterName(req);
            return (
              <GlassCard key={req._id} padding="md" className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <Typography variant="subtitle" weight="bold" color="textPrimary">
                      {requesterName}
                    </Typography>
                    <Typography variant="caption" color="textSecondary">
                      Wants to join {tripName}
                    </Typography>
                  </div>
                  <Badge variant="warning" size="sm" label="Pending" />
                </div>
                {reqExt.message ? (
                  <Typography variant="bodySm" color="textSecondary">
                    “{reqExt.message}”
                  </Typography>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={isApprovingJoin || isRejectingJoin || !resolvedTripId}
                    onClick={() =>
                      approveJoin({ tripId: resolvedTripId, requestId: req._id })
                    }
                  >
                    Approve
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={isApprovingJoin || isRejectingJoin || !resolvedTripId}
                    onClick={() =>
                      rejectJoin({ tripId: resolvedTripId, requestId: req._id })
                    }
                  >
                    Reject
                  </Button>
                </div>
              </GlassCard>
            );
          })}
        </div>
      )}
      </div>

      {/* Invitation Detail Modal (API-183) */}
      <Modal
        isOpen={Boolean(selectedInviteId)}
        onClose={() => setSelectedInviteId('')}
        title="Invitation Details"
        footer={
          <Button variant="outline" size="sm" onClick={() => setSelectedInviteId('')}>
            Close
          </Button>
        }
      >
        {detailLoading ? (
          <Skeleton height={96} />
        ) : selectedInviteDetail ? (
          <div className="space-y-2.5 text-sm">
            <div className="flex items-center justify-between">
              <strong style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                {typeof selectedInviteDetail.tripId === 'object'
                  ? selectedInviteDetail.tripId.name || 'Trip Invitation'
                  : 'Trip Invitation'}
              </strong>
              <Badge variant="info" size="sm" label={selectedInviteDetail.status} />
            </div>
            {selectedInviteDetail.fromUser?.displayName ? (
              <p style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                From: {selectedInviteDetail.fromUser.displayName}
              </p>
            ) : null}
            {selectedInviteDetail.message ? (
              <p style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                Message: &ldquo;{selectedInviteDetail.message}&rdquo;
              </p>
            ) : null}
            {selectedInviteDetail.createdAt ? (
              <p
                className="text-xs"
                style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
              >
                {formatDateRange(
                  selectedInviteDetail.createdAt,
                  selectedInviteDetail.expiresAt,
                )}
              </p>
            ) : null}
          </div>
        ) : (
          <Typography variant="bodySm" color="textSecondary">
            Unable to load invitation details.
          </Typography>
        )}
      </Modal>

      {/* Send Invitation Modal (API-182) */}
      <Modal
        isOpen={sendModalOpen}
        onClose={() => setSendModalOpen(false)}
        title="Send Trip Invitation"
        description="Invite another Wakeru traveler directly to one of your trips."
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setSendModalOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="send-invitation-form"
              variant="primary"
              size="sm"
              loading={isSending}
              disabled={!selectedRecipientValid || isSending}
            >
              Send Invite
            </Button>
          </>
        }
      >
        <form
          id="send-invitation-form"
          onSubmit={(e) => void handleSendInvitation(e)}
          className="space-y-3"
        >
          <label
            className="flex flex-col gap-1.5 text-sm font-semibold"
            style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
          >
            Trip
            <select
              value={selectedTripId || trips[0]?._id || ''}
              onChange={(e) => setSelectedTripId(e.target.value)}
              className="min-h-11 rounded-xl border bg-transparent px-3 text-sm"
              style={{
                borderColor: 'var(--token-semantic-colors-border-default)',
                color: 'var(--token-semantic-colors-text-primary)',
              }}
            >
              {trips.map((t) => (
                <option key={t._id} value={t._id}>
                  {t.title}
                </option>
              ))}
            </select>
          </label>

          <Input
            label="Search traveler by name or email"
            placeholder="Type at least 2 characters..."
            value={recipientQuery}
            onChangeText={query=>{setRecipientQuery(query);setSelectedRecipientId('');}}
          />

          <div aria-live="polite">
          {currentQuery.length < 2 ? (
            <p role="status" className="text-xs">Type at least 2 characters to search Wakeru accounts.</p>
          ) : waitingForSearch ? (
            <p role="status" className="text-xs">Searching users…</p>
          ) : searchFailed ? (
            <div role="alert" className="space-y-2 text-xs"><p>Could not search users right now.</p>
              <Button type="button" variant="outline" size="sm" onClick={()=>void retrySearch()}>Retry search</Button></div>
          ) : searchedUsers.length === 0 ? (
            <p role="status" className="text-xs">No matching users found.</p>
          ) : (
            <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-xl border p-2" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
              <p role="status" className="text-xs">{searchedUsers.length} matching {searchedUsers.length===1?'user':'users'} found.</p>
              {searchedUsers.map((u) => {
                const uid = u.firebaseUid || u._id || u.id || '';
                const isSelected = selectedRecipientId === uid;
                return (
                  <button
                    key={uid}
                    type="button"
                    disabled={!uid}
                    aria-pressed={isSelected}
                    onClick={() => setSelectedRecipientId(uid)}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs"
                    style={{
                      backgroundColor: isSelected
                        ? 'var(--token-semantic-colors-interaction-primary-soft)'
                        : 'transparent',
                      color: 'var(--token-semantic-colors-text-primary)',
                    }}
                  >
                    <span className="font-semibold">
                      {u.displayName || u.name || u.email}
                    </span>
                    <span style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}>
                      {u.email}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
          </div>

          <Input
            label="Message (optional)"
            placeholder="Join our group trip!"
            value={inviteMessage}
            onChangeText={setInviteMessage}
          />
        </form>
      </Modal>
    </div>
  );
}
