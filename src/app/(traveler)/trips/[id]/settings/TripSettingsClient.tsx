'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { PublishBlueprintModal } from '@/components/community/PublishBlueprintModal';
import { useAuth } from '@/features/auth/AuthContext';
import {
  useArchiveTrip,
  useDeleteTripPermanent,
  useGenerateInvite,
  useRemoveMember,
  useRevokeInvite,
  useTransferOwnership,
  useTrip,
  useTripMembers,
  useUnarchiveTrip,
  useUpdateMemberRole,
  useUpdateTrip,
} from '@/hooks/useTrips';
import { formatCurrency } from '@/lib/formatters';
import {
  getTripDeleteEligibility,
  hasMemberOpenBalance,
  isUserTripAdmin,
  isUserTripOwner,
  resolveMemberEffectiveRole,
} from '@/lib/tripPermissions';
import { showConfirmDialog } from '@/stores/dialog.store';
import { showToast } from '@/stores/toast.store';
import type { ITrip, ITripMember, SplitMethod } from '@/types/trip.types';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
import { Input } from '@/design-system/components/Input';
import { Modal } from '@/design-system/components/Modal';
import { Avatar, Switch } from '@/design-system/components/Primitives';
import { SegmentedTabs } from '@/design-system/components/SegmentedControl';
import { Typography } from '@/design-system/components/Typography';

export function TripSettingsClient({ tripId }: { tripId: string }) {
  const { data: trip, isLoading, isPlaceholderData, isError, refetch } = useTrip(tripId);

  if (isPlaceholderData || (isLoading && !trip)) {
    return (
      <div className="w-full space-y-5">
        <Skeleton height={52} />
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          <Skeleton height={340} className="xl:col-span-7" />
          <Skeleton height={340} className="xl:col-span-5" />
        </div>
      </div>
    );
  }

  if (isError) return <RetryErrorState title="Trip settings unavailable" message="Refresh to verify the trip before changing its lifecycle." onRetry={()=>void refetch()} />;

  if (!trip || (trip._id || trip.id) !== tripId) {
    return (
      <Card variant="outlined" padding="lg">
        <Typography variant="bodySm" color="textSecondary">
          Trip not found.
        </Typography>
      </Card>
    );
  }

  return (
    <TripSettingsInner
      key={`${trip._id}-${trip.updatedAt || trip.title}-${trip.ownerId || trip.createdBy || ''}`}
      tripId={tripId}
      trip={trip}
    />
  );
}

function TripSettingsInner({
  tripId,
  trip,
}: {
  tripId: string;
  trip: ITrip;
}) {
  const router = useRouter();
  const { user } = useAuth();
  const isOwner = useMemo(() => isUserTripOwner(trip, user), [trip, user]);
  const isAdmin = useMemo(() => isUserTripAdmin(trip, user), [trip, user]);
  const deleteEligibility = useMemo(() => getTripDeleteEligibility(trip), [trip]);

  const currentUserIds = useMemo(
    () =>
      new Set(
        [user?._id, user?.id, user?.firebaseUid]
          .filter(Boolean)
          .map(String),
      ),
    [user],
  );

  const [title, setTitle] = useState(trip.title || '');
  const [description, setDescription] = useState(trip.description || '');
  const [startDate, setStartDate] = useState(
    trip.startDate ? trip.startDate.split('T')[0] : '',
  );
  const [endDate, setEndDate] = useState(
    trip.endDate ? trip.endDate.split('T')[0] : '',
  );
  const [totalBudget, setTotalBudget] = useState(
    trip.totalBudget ? String(trip.totalBudget) : '',
  );
  const [defaultSplitMethod, setDefaultSplitMethod] = useState<SplitMethod>(
    trip.defaultSplitMethod || 'equal',
  );
  const [allowAnyPayer, setAllowAnyPayer] = useState<boolean>(
    trip.allowAnyPayer ?? true,
  );

  const { data: membersPayload } = useTripMembers(tripId);
  const membersList = useMemo<ITripMember[]>(
    () => (membersPayload?.members?.length ? membersPayload.members : (trip.members ?? [])),
    [membersPayload, trip],
  );
  const activeMembers = useMemo(
    () => membersList.filter((m) => m.isActive !== false),
    [membersList],
  );
  const transferableCandidates = useMemo(
    () =>
      activeMembers.filter(
        (m) => resolveMemberEffectiveRole(trip, m) !== 'owner',
      ),
    [activeMembers, trip],
  );

  const inviteCodeStr =
    typeof trip.inviteCode === 'string'
      ? trip.inviteCode
      : trip.inviteCode?.code || '';
  const baseCurrency = trip.baseCurrency || 'INR';

  const updateTripMutation = useUpdateTrip();
  const generateInviteMutation = useGenerateInvite();
  const revokeInviteMutation = useRevokeInvite();
  const archiveMutation = useArchiveTrip();
  const unarchiveMutation = useUnarchiveTrip();
  const deleteMutation = useDeleteTripPermanent();
  const updateRoleMutation = useUpdateMemberRole();
  const removeMemberMutation = useRemoveMember();
  const transferOwnershipMutation = useTransferOwnership();

  const [publishModalOpen, setPublishModalOpen] = useState(false);
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [selectedNewOwnerId, setSelectedNewOwnerId] = useState('');

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    if (!title.trim()) {
      showToast.warning('Required', 'Trip title cannot be empty.');
      return;
    }
    const numericBudget = totalBudget.trim() ? Number(totalBudget) : undefined;
    try {
      await updateTripMutation.mutateAsync({
        tripId,
        data: {
          title: title.trim(),
          description: description.trim() || undefined,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
          totalBudget:
            numericBudget && Number.isFinite(numericBudget) && numericBudget > 0
              ? numericBudget
              : undefined,
          defaultSplitMethod,
          allowAnyPayer,
        },
      });
      router.push(`/trips/${tripId}`);
    } catch (err) {
      showToast.fromError(err, 'Failed to Save Trip Settings');
    }
  };

  const handleTransferOwnership = async () => {
    if (!selectedNewOwnerId) {
      showToast.warning('Select Member', 'Choose a new trip owner first.');
      return;
    }
    try {
      await transferOwnershipMutation.mutateAsync({
        tripId,
        newOwnerUserId: selectedNewOwnerId,
      });
      setTransferModalOpen(false);
      setSelectedNewOwnerId('');
    } catch {
      // handled by mutation onError
    }
  };

  const handlePermanentDelete = () => {
    if (!isOwner || !deleteEligibility.canDelete) {
      showToast.warning(
        'Archive Required',
        deleteEligibility.reason ||
          'Only empty, unpopulated drafts can be permanently deleted. Archive instead.',
      );
      return;
    }
    showConfirmDialog({
      title: 'Delete Empty Draft Permanently',
      message:
        'This draft has no expenses, destinations, or plan data. Deleting it permanently removes all invites.',
      confirmLabel: 'Delete Permanently',
      destructive: true,
      onConfirm: () => {
        void deleteMutation
          .mutateAsync(tripId)
          .then(() => router.replace('/trips'))
          .catch(() => undefined);
      },
    });
  };

  return (
    <div className="w-full space-y-5">
      {/* Header Bar */}
      <Card
        variant="outlined"
        padding="md"
        className="flex flex-wrap items-center justify-between gap-4"
      >
        <div className="flex min-w-0 items-center gap-3">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => router.push(`/trips/${tripId}`)}
            leftIcon={<AppIcon name="arrow-left" size={16} />}
          >
            Back to Trip
          </Button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Typography variant="h2" weight="bold" color="textPrimary" truncate>
                {trip.title} · Settings
              </Typography>
              <Badge
                variant={isOwner ? 'warning' : isAdmin ? 'info' : 'neutral'}
                size="sm"
                label={isOwner ? 'Owner' : isAdmin ? 'Admin' : 'Member'}
              />
            </div>
            <Typography variant="caption" color="textSecondary">
              Manage trip details, budget &amp; split defaults, crew roles, invites, and lifecycle controls.
            </Typography>
          </div>
        </div>
      </Card>

      {!isAdmin ? (
        <Card
          variant="outlined"
          padding="sm"
          className="flex items-center gap-2"
          style={{
            borderColor: 'var(--token-semantic-colors-feedback-warning-border)',
            backgroundColor: 'var(--token-semantic-colors-feedback-warning-background)',
          }}
        >
          <AppIcon name="lock" size={15} className="shrink-0" />
          <Typography variant="caption" weight="medium" color="textPrimary">
            View-only access: Only the trip Owner or Admins can update trip settings and manage invites.
          </Typography>
        </Card>
      ) : null}

      {/* Main 12-col Card Grid */}
      <form onSubmit={(e) => void handleSave(e)} className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Card 1: General Details */}
        <Card variant="outlined" padding="md" className="space-y-4 xl:col-span-7">
          <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
            <div>
              <Typography variant="subtitle" weight="bold" color="textPrimary">
                General Details
              </Typography>
              <Typography variant="caption" color="textSecondary">
                Title, dates, and shared trip summary.
              </Typography>
            </div>
            <AppIcon name="sliders" size={16} color="var(--token-semantic-colors-text-tertiary)" />
          </div>

          <Input
            label="Trip Title"
            value={title}
            onChangeText={setTitle}
            disabled={!isAdmin}
            required
          />
          <Input
            label="Description"
            value={description}
            onChangeText={setDescription}
            disabled={!isAdmin}
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Start Date"
              type="date"
              value={startDate}
              onChangeText={setStartDate}
              disabled={!isAdmin}
            />
            <Input
              label="End Date"
              type="date"
              value={endDate}
              onChangeText={setEndDate}
              disabled={!isAdmin}
            />
          </div>
        </Card>

        {/* Card 2: Budget & Expense Policy */}
        <Card
          id="budget"
          variant="outlined"
          padding="md"
          className="flex flex-col justify-between gap-4 scroll-mt-6 xl:col-span-5"
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
              <div>
                <Typography variant="subtitle" weight="bold" color="textPrimary">
                  Budget &amp; Expense Policy
                </Typography>
                <Typography variant="caption" color="textSecondary">
                  Budget limit, default split rule, and expense entry rights.
                </Typography>
              </div>
              <AppIcon name="wallet" size={16} color="var(--token-semantic-colors-text-tertiary)" />
            </div>

            <Input
              label={`Group Budget (${baseCurrency})`}
              type="number"
              min="0"
              placeholder="Leave blank for no limit"
              value={totalBudget}
              onChangeText={setTotalBudget}
              disabled={!isAdmin}
            />

            <div className="space-y-2">
              <Typography variant="caption" weight="semibold" color="textSecondary">
                Default Split Method
              </Typography>
              <SegmentedTabs<SplitMethod>
                tabs={[
                  { key: 'equal', label: 'Equal' },
                  { key: 'percentage', label: 'Percent' },
                  { key: 'shares', label: 'Shares' },
                  { key: 'exact', label: 'Exact' },
                ]}
                activeKey={defaultSplitMethod}
                onChange={(val) => {
                  if (isAdmin) setDefaultSplitMethod(val);
                }}
                size="sm"
              />
            </div>

            <div
              className="flex items-center justify-between gap-4 rounded-xl border p-3"
              style={{
                borderColor: 'var(--token-semantic-colors-border-subtle)',
                backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
              }}
            >
              <div className="min-w-0">
                <Typography variant="bodySm" weight="semibold" color="textPrimary">
                  Allow members to add shared expenses
                </Typography>
                <Typography variant="caption" color="textSecondary">
                  Lets members log bills paid upfront. Never grants rights over other members&apos; settlements.
                </Typography>
              </div>
              <Switch
                checked={allowAnyPayer}
                onChange={(next) => {
                  if (isAdmin) setAllowAnyPayer(next);
                }}
                label="Allow any payer"
              />
            </div>
          </div>

          {isAdmin ? (
            <div className="flex justify-end border-t pt-3" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
              <Button
                type="submit"
                variant="primary"
                loading={updateTripMutation.isPending}
                leftIcon={<AppIcon name="check" size={15} />}
              >
                Save Settings
              </Button>
            </div>
          ) : null}
        </Card>
      </form>

      {/* Secondary 12-col Grid: Crew Roles + Invites & Blueprint */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Card 3: Crew Roles & Ownership */}
        <Card variant="outlined" padding="md" className="space-y-4 xl:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
            <div>
              <Typography variant="subtitle" weight="bold" color="textPrimary">
                Crew Roles &amp; Permissions ({activeMembers.length})
              </Typography>
              <Typography variant="caption" color="textSecondary">
                Owner appoints/removes admins &amp; controls archive/delete. Admins manage trip settings, invites, and settled member removals.
              </Typography>
            </div>
            {isOwner && transferableCandidates.length > 0 ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                leftIcon={<AppIcon name="repeat" size={14} />}
                onClick={() => {
                  setSelectedNewOwnerId(transferableCandidates[0]?.userId || '');
                  setTransferModalOpen(true);
                }}
              >
                Transfer Ownership
              </Button>
            ) : null}
          </div>

          <div className="space-y-2.5">
            {activeMembers.map((member) => {
              const name = member.displayName || member.name || 'Member';
              const effRole = resolveMemberEffectiveRole(trip, member);
              const isRowOwner = effRole === 'owner';
              const isRowAdmin = effRole === 'admin';
              const isSelf = currentUserIds.has(member.userId);
              const openBalance = hasMemberOpenBalance(member);
              const netBalance =
                Number(member.totalPaidBase || 0) - Number(member.totalOwesBase || 0);

              const canToggleAdmin = isOwner && !isRowOwner;
              const canRemoveRow =
                !isRowOwner &&
                !isSelf &&
                ((isOwner && true) || (isAdmin && !isRowAdmin)) &&
                !openBalance;

              return (
                <Card
                  key={member.userId || member.id}
                  variant="outlined"
                  padding="sm"
                  className="flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar
                      url={member.photoURL || member.avatar}
                      fallback={name.charAt(0)}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Typography variant="bodySm" weight="semibold" color="textPrimary" truncate>
                          {name}
                        </Typography>
                        <Badge
                          variant={
                            isRowOwner ? 'warning' : isRowAdmin ? 'info' : 'neutral'
                          }
                          size="sm"
                          label={effRole.charAt(0).toUpperCase() + effRole.slice(1)}
                        />
                        {isSelf ? (
                          <Badge variant="neutral" size="sm" label="You" />
                        ) : null}
                      </div>
                      <Typography variant="caption" color="textSecondary" className="tabular-nums">
                        {openBalance
                          ? `Open balance: ${netBalance >= 0 ? '+' : '−'}${formatCurrency(Math.abs(netBalance), baseCurrency)}`
                          : 'Balanced (no open debt)'}
                      </Typography>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {isRowOwner ? (
                      <Typography variant="caption" color="textTertiary">
                        {isSelf
                          ? transferableCandidates.length > 0
                            ? 'Transfer ownership to leave'
                            : 'Trip owner'
                          : 'Protected Owner'}
                      </Typography>
                    ) : null}

                    {canToggleAdmin ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        loading={updateRoleMutation.isPending}
                        onClick={() =>
                          void updateRoleMutation.mutateAsync({
                            tripId,
                            userId: member.userId,
                            role: isRowAdmin ? 'member' : 'admin',
                          })
                        }
                      >
                        {isRowAdmin ? 'Make Member' : 'Make Admin'}
                      </Button>
                    ) : null}

                    {!isRowOwner && !isSelf && (isOwner || (isAdmin && !isRowAdmin)) ? (
                      openBalance ? (
                        <span
                          className="rounded-lg border px-2.5 py-1 text-[11px] font-medium"
                          style={{
                            borderColor: 'var(--token-semantic-colors-border-subtle)',
                            color: 'var(--token-semantic-colors-text-tertiary)',
                          }}
                          title="Settle open balances and payment claims before removing this member."
                        >
                          Settle balance first
                        </span>
                      ) : (
                        <Button
                          type="button"
                          variant="danger"
                          size="sm"
                          disabled={!canRemoveRow}
                          loading={removeMemberMutation.isPending}
                          onClick={() =>
                            showConfirmDialog({
                              title: 'Remove Member',
                              message: `Remove ${name} from this trip?`,
                              confirmLabel: 'Remove',
                              destructive: true,
                              onConfirm: () => {
                                void removeMemberMutation.mutateAsync({
                                  tripId,
                                  userId: member.userId,
                                });
                              },
                            })
                          }
                        >
                          Remove
                        </Button>
                      )
                    ) : null}
                  </div>
                </Card>
              );
            })}
          </div>
        </Card>

        {/* Right Stack: Invites, Blueprint, Lifecycle & Archive */}
        <div className="space-y-5 xl:col-span-5">
          {isAdmin ? (
            <Card variant="outlined" padding="md" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
                <div>
                  <Typography variant="subtitle" weight="bold" color="textPrimary">
                    Invite Link &amp; Code
                  </Typography>
                  <Typography variant="caption" color="textSecondary">
                    {inviteCodeStr
                      ? `Active code: ${inviteCodeStr}`
                      : 'No active invite code generated.'}
                  </Typography>
                </div>
                <AppIcon name="link" size={16} color="var(--token-semantic-colors-text-tertiary)" />
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  loading={generateInviteMutation.isPending}
                  onClick={() => void generateInviteMutation.mutateAsync({ tripId })}
                >
                  {inviteCodeStr ? 'Regenerate Code' : 'Generate Code'}
                </Button>
                {inviteCodeStr ? (
                  <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    loading={revokeInviteMutation.isPending}
                    onClick={() =>
                      showConfirmDialog({
                        title: 'Revoke Invite Code?',
                        message: 'New travelers will no longer be able to join using this code.',
                        confirmLabel: 'Revoke',
                        destructive: true,
                        onConfirm: () => {
                          void revokeInviteMutation.mutateAsync(tripId);
                        },
                      })
                    }
                  >
                    Revoke Invite
                  </Button>
                ) : null}
              </div>
            </Card>
          ) : null}

          {isAdmin ? (
            <Card variant="outlined" padding="md" className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <Typography variant="subtitle" weight="bold" color="textPrimary">
                    Share as Community Blueprint
                  </Typography>
                  <Typography variant="caption" color="textSecondary">
                    Publish a sanitized, cloneable itinerary template for other travelers.
                  </Typography>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setPublishModalOpen(true)}
                  leftIcon={<AppIcon name="share-2" size={14} />}
                  className="shrink-0"
                >
                  Publish
                </Button>
              </div>
            </Card>
          ) : null}

          {/* Lifecycle, Archive & Empty Draft Deletion */}
          <Card variant="outlined" padding="md" className="space-y-4">
            <div className="border-b pb-3" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
              <Typography variant="subtitle" weight="bold" color="textPrimary">
                Archive &amp; Trip Lifecycle
              </Typography>
              <Typography variant="caption" color="textSecondary">
                {deleteEligibility.canDelete
                  ? 'Empty drafts with no expenses, other travelers, destinations, or plan data can be archived or permanently deleted by the Owner.'
                  : (deleteEligibility.reason ||
                      'Archiving preserves all trip data safely; permanent deletion is reserved for empty drafts.')}
              </Typography>
            </div>

            {isOwner ? (
              <div className="flex flex-wrap items-center gap-2.5">
                <Button
                  type="button"
                  variant={deleteEligibility.canDelete ? 'outline' : 'primary'}
                  loading={archiveMutation.isPending || unarchiveMutation.isPending}
                  onClick={() =>
                    trip.isArchived
                      ? void unarchiveMutation.mutateAsync(tripId)
                      : void archiveMutation.mutateAsync(tripId)
                  }
                  leftIcon={<AppIcon name={trip.isArchived ? 'refresh-cw' : 'package'} size={15} />}
                >
                  {trip.isArchived ? 'Restore Trip' : 'Archive Trip'}
                </Button>

                {deleteEligibility.canDelete ? (
                  <Button
                    type="button"
                    variant="danger"
                    loading={deleteMutation.isPending}
                    onClick={handlePermanentDelete}
                    leftIcon={<AppIcon name="trash-2" size={15} />}
                  >
                    Delete Empty Draft
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    disabled
                    title={
                      deleteEligibility.reason ||
                      'Permanent deletion is reserved for empty drafts. Archive instead.'
                    }
                  >
                    {deleteEligibility.shortLabel || 'Delete Locked'}
                  </Button>
                )}
              </div>
            ) : (
              <Typography variant="caption" color="textSecondary">
                Only the trip Owner can archive, restore, transfer ownership, or delete this trip.
              </Typography>
            )}
          </Card>
        </div>
      </div>

      {/* Ownership Transfer Modal */}
      <Modal
        isOpen={transferModalOpen}
        onClose={() => setTransferModalOpen(false)}
        title="Transfer Trip Ownership"
        description="Choose an active trip member to become the new Owner. Your role will become Admin."
      >
        <div className="space-y-4">
          <div className="space-y-2">
            {transferableCandidates.map((m) => {
              const mName = m.displayName || m.name || 'Member';
              const isSelected = selectedNewOwnerId === m.userId;
              const effRole = resolveMemberEffectiveRole(trip, m);
              return (
                <button
                  key={m.userId}
                  type="button"
                  onClick={() => setSelectedNewOwnerId(m.userId)}
                  className="flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-left transition-colors cursor-pointer"
                  style={{
                    borderColor: isSelected
                      ? 'var(--token-semantic-colors-interaction-primary-default)'
                      : 'var(--token-semantic-colors-border-subtle)',
                    backgroundColor: isSelected
                      ? 'var(--token-semantic-colors-interaction-primary-soft)'
                      : 'var(--token-semantic-colors-surface-raised)',
                  }}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Avatar url={m.photoURL || m.avatar} fallback={mName.charAt(0)} size="sm" />
                    <div className="min-w-0">
                      <Typography variant="bodySm" weight="semibold" color="textPrimary" truncate>
                        {mName}
                      </Typography>
                      <Typography variant="caption" color="textSecondary">
                        Current role: {effRole}
                      </Typography>
                    </div>
                  </div>
                  {isSelected ? (
                    <AppIcon
                      name="check-circle"
                      size={18}
                      color="var(--token-semantic-colors-interaction-primary-default)"
                    />
                  ) : null}
                </button>
              );
            })}
          </div>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setTransferModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              loading={transferOwnershipMutation.isPending}
              disabled={!selectedNewOwnerId}
              onClick={() => void handleTransferOwnership()}
            >
              Confirm Transfer
            </Button>
          </div>
        </div>
      </Modal>

      <PublishBlueprintModal
        isOpen={publishModalOpen}
        onClose={() => setPublishModalOpen(false)}
        trip={trip}
      />
    </div>
  );
}
