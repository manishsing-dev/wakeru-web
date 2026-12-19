'use client';

import React, { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  useInviteBusinessMember,
  useRemoveBusinessMember,
  useUpdateBusinessMember,
  useVendorBusinessDetail,
  useVendorBusinessMembers,
} from '@/hooks/useLocal';
import { formatDate } from '@/lib/formatters';
import { showConfirmDialog } from '@/stores/dialog.store';
import { showToast } from '@/stores/toast.store';
import { BusinessNavTabs } from '@/features/vendor/BusinessNavTabs';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { PageHeader } from '@/design-system/components/CompactShellPrimitives';
import { EmptyState, RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
import { Input } from '@/design-system/components/Input';
import { Typography } from '@/design-system/components/Typography';

const ROLE_DESCRIPTIONS: Record<'owner' | 'manager' | 'staff', string> = {
  owner: 'Full control including payouts, team permissions, KYC, services, and bookings.',
  manager: 'Manage business details, services, media, offers, bookings, and guest inbox.',
  staff: 'View bookings and handle check-ins / guest inbox messages. No pricing or payout access.',
};

export default function BusinessTeamPage() {
  const params = useParams();
  const router = useRouter();
  const businessId = typeof params.id === 'string' ? params.id : '';

  const { data: business } = useVendorBusinessDetail(businessId);
  const {
    data: roster,
    isLoading,
    isError,
    isFetching,
    refetch,
  } = useVendorBusinessMembers(businessId);
  const inviteMutation = useInviteBusinessMember();
  const updateMutation = useUpdateBusinessMember();
  const removeMutation = useRemoveBusinessMember();

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'manager' | 'staff'>('staff');

  const isOwner = roster?.actorRole === 'owner';
  const members = roster?.members ?? [];

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim() || !inviteEmail.includes('@')) {
      showToast.warning('Valid Email Required', 'Enter your teammate’s registered email.');
      return;
    }
    try {
      await inviteMutation.mutateAsync({
        businessId,
        data: { email: inviteEmail.trim().toLowerCase(), role: inviteRole },
      });
      setInviteEmail('');
      showToast.success('Team Member Added', `Assigned ${inviteRole} access cleanly.`);
    } catch (err) {
      showToast.fromError(err, 'Invite Failed');
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <PageHeader
        pattern
        eyebrow="Access Control"
        title={`Team & Roles${business?.businessName ? ` · ${business.businessName}` : ''}`}
        subtitle="Invite managers or front-desk staff and enforce least-privilege business permissions."
        backLabel="Business"
        onBack={() => router.push(`/vendor/businesses/${businessId}`)}
        actions={
          roster?.actorRole ? (
            <Badge variant="info" size="sm">
              Your role: {roster.actorRole.toUpperCase()}
            </Badge>
          ) : null
        }
      />

      <BusinessNavTabs businessId={businessId} activeTab="team" />

      {isOwner ? (
        <Card variant="outlined" padding="md" className="space-y-4">
          <div>
            <Typography variant="h3" weight="bold" color="textPrimary">
              Invite Staff or Manager
            </Typography>
            <Typography variant="caption" color="textSecondary">
              Staff can confirm bookings and respond in Inbox; only owners can change payouts or team roles.
            </Typography>
          </div>
          <form onSubmit={(e) => void handleInvite(e)} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div className="sm:col-span-2">
              <Input
                label="Teammate Email *"
                type="email"
                placeholder="manager@resort.in"
                value={inviteEmail}
                onChangeText={setInviteEmail}
                required
              />
            </div>
            <div className="flex gap-2 items-end">
              <div className="flex-1">
                <label htmlFor="invite-role-select" className="block text-xs font-semibold text-secondary mb-1">
                  Role
                </label>
                <select
                  id="invite-role-select"
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value === 'manager' ? 'manager' : 'staff')}
                  className="w-full rounded-md border border-default bg-surface px-3 py-2 text-sm text-primary"
                >
                  <option value="staff">Staff (Bookings &amp; Inbox)</option>
                  <option value="manager">Manager (Catalog &amp; Ops)</option>
                </select>
              </div>
              <Button type="submit" variant="primary" size="sm" isLoading={inviteMutation.isPending}>
                Invite
              </Button>
            </div>
          </form>
        </Card>
      ) : null}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {(['owner', 'manager', 'staff'] as const).map((r) => (
          <Card key={r} variant="outlined" padding="sm" className="space-y-1">
            <Badge variant={r === 'owner' ? 'success' : r === 'manager' ? 'info' : 'neutral'} size="sm">
              {r.toUpperCase()}
            </Badge>
            <p className="text-xs text-secondary pt-1">{ROLE_DESCRIPTIONS[r]}</p>
          </Card>
        ))}
      </div>

      <Card variant="outlined" padding="md" className="space-y-3">
        <Typography variant="h3" weight="bold" color="textPrimary">
          Active &amp; Invited Members ({members.length})
        </Typography>

        {isLoading ? (
          <Skeleton height={120} />
        ) : isError ? (
          <RetryErrorState
            title="Could not load team members"
            message="Role roster is unavailable right now. Please retry."
            isRetrying={isFetching}
            onRetry={() => void refetch()}
          />
        ) : members.length === 0 ? (
          <EmptyState
            compact
            contained={false}
            icon="users"
            title="Only You Right Now"
            description="Invite a property manager or front-desk teammate above to share operations safely."
          />
        ) : (
          <div className="space-y-2">
            {members.map((m) => {
              const roleLower = String(m.role || 'staff').toLowerCase();
              const isPrimaryOwner = roleLower === 'owner';
              return (
                <div
                  key={m.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3"
                  style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-primary truncate">
                        {m.email || m.vendorAccountId || m.mongoUserId || m.id}
                      </p>
                      <Badge
                        variant={isPrimaryOwner ? 'success' : roleLower === 'manager' ? 'info' : 'neutral'}
                        size="sm"
                      >
                        {roleLower.toUpperCase()}
                      </Badge>
                      <Badge variant={m.status === 'active' ? 'success' : 'warning'} size="sm">
                        {m.status}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-tertiary">
                      Added {m.createdAt ? formatDate(m.createdAt) : 'recently'}
                      {Array.isArray(m.permissions) && m.permissions.length > 0
                        ? ` · ${m.permissions.length} permissions`
                        : ''}
                    </p>
                  </div>

                  {isOwner && !isPrimaryOwner ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label={`Role for ${m.email || m.id}`}
                        value={roleLower === 'manager' ? 'manager' : 'staff'}
                        onChange={(e) => {
                          const nextRole = e.target.value === 'manager' ? 'manager' : 'staff';
                          updateMutation.mutate(
                            { businessId, memberId: m.id, data: { role: nextRole } },
                            {
                              onSuccess: () => showToast.success('Updated', `Role set to ${nextRole}.`),
                              onError: (err) => showToast.fromError(err, 'Role Update Failed'),
                            },
                          );
                        }}
                        className="rounded-md border border-default bg-surface px-2.5 py-1 text-xs text-primary"
                      >
                        <option value="staff">Staff</option>
                        <option value="manager">Manager</option>
                      </select>
                      <Button
                        size="sm"
                        variant="danger"
                        isLoading={removeMutation.isPending}
                        onClick={() =>
                          showConfirmDialog({
                            title: 'Remove Team Member?',
                            message: `Revoke ${m.email || 'this teammate'}’s access to ${business?.businessName || 'this business'}?`,
                            confirmLabel: 'Remove',
                            destructive: true,
                            onConfirm: () => {
                              removeMutation.mutate(
                                { businessId, memberId: m.id },
                                {
                                  onSuccess: () => showToast.info('Removed', 'Team member access revoked.'),
                                  onError: (err) => showToast.fromError(err, 'Remove Failed'),
                                },
                              );
                            },
                          })
                        }
                      >
                        Remove
                      </Button>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
