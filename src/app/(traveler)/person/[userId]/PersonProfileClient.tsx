'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/features/auth/AuthContext';
import {
  useAcceptFriendRequest,
  useRemoveFriend,
  useSendFriendRequest,
} from '@/hooks/useFriends';
import { usePublicProfile, useUpgradeRole } from '@/hooks/useUsers';
import { canManagePlatformRoles } from '@/lib/roleHelpers';
import { showToast } from '@/stores/toast.store';
import {
  usePersonActivity,
  usePersonDetail,
  usePersonFullDetail,
  usePersonProfile,
  useSettlementOptions,
  useSharedExpenses,
  useSharedTrips,
} from '@/hooks/usePerson';
import { formatCurrency, formatDate, getInitials } from '@/lib/formatters';
import { showConfirmDialog } from '@/stores/dialog.store';
import { LeafletMap } from '@/components/map/LeafletMap';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { EmptyState, RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
import { GlassCard } from '@/design-system/components/GlassCard';
import { SegmentedTabs } from '@/design-system/components/SegmentedControl';
import { Typography } from '@/design-system/components/Typography';

type PersonTab = 'overview' | 'trips' | 'expenses' | 'activity';

interface PersonProfileShape {
  balance?: {
    baseCurrency?: string | null;
    netBalance?: number | null;
    byCurrency?: { baseCurrency: string; netBalance: number }[];
  };
  user?: {
    _id?: string;
    displayName?: string;
    email?: string;
    username?: string;
    bio?: string;
  };
  friendshipStatus?: string;
  requestId?: string;
  stats?: {
    netBalance?: number;
    sharedTripsCount?: number;
    sharedExpensesCount?: number;
    totalSharedVolume?: number;
  };
}

interface SharedTripItem {
  _id: string;
  title: string;
  status?: string;
  baseCurrency?: string;
  stops?: Array<{
    title?: string;
    city?: string;
    coordinates?: { coordinates?: [number, number] };
  }>;
}

interface SharedExpenseItem {
  _id: string;
  title: string;
  category?: string;
  amountLocal?: number;
  amountBase?: number;
  localCurrency?: string;
  date: string;
  isSettled?: boolean;
}

interface ActivityItem {
  _id?: string;
  title?: string;
  description?: string;
  createdAt?: string;
}

export function PersonProfileClient({ userId }: { userId: string }) {
  const router = useRouter();
  const { user: currentUser } = useAuth();
  const canManageRoles = canManagePlatformRoles(currentUser);
  const [activeTab, setActiveTab] = useState<PersonTab>('overview');
  const [selectedRole, setSelectedRole] = useState<
    'user' | 'premium' | 'business' | 'customer' | 'vendor' | 'admin'
  >('user');

  const {
    data: profileRaw,
    isLoading: profileLoading,
    isError: profileError,
    refetch: refetchProfile,
  } = usePersonProfile(userId);
  const { data: fullDetailRaw } = usePersonFullDetail(userId);
  const { data: personDetailRaw } = usePersonDetail(userId);
  const { data: publicProfile } = usePublicProfile(userId);
  const { data: tripsPages } = useSharedTrips(userId);
  const { data: expensesPages } = useSharedExpenses(userId);
  const { data: activityRaw } = usePersonActivity(userId, 15);
  const { data: settlementOpts } = useSettlementOptions(userId);

  const sendFriendReq = useSendFriendRequest();
  const removeFriend = useRemoveFriend();
  const acceptFriendReq = useAcceptFriendRequest();
  const upgradeRoleMutation = useUpgradeRole();

  const fullDetail = fullDetailRaw as PersonProfileShape | undefined;
  const baseDetail = personDetailRaw as PersonProfileShape | undefined;
  const profile = (profileRaw as PersonProfileShape | undefined) || fullDetail || baseDetail;
  const person = profile?.user;
  const displayName =
    person?.displayName || publicProfile?.displayName || 'Traveler';
  const personBio = person?.bio || publicProfile?.bio;
  const balance = profile?.balance || fullDetail?.balance || baseDetail?.balance;
  const legacyNet = balance ? balance.netBalance : profile?.stats?.netBalance;
  const rows = balance?.byCurrency?.length ? balance.byCurrency :
    typeof legacyNet === 'number' ? [{ baseCurrency: balance?.baseCurrency || 'INR', netBalance: legacyNet }] : [];

  const sharedTrips = useMemo<SharedTripItem[]>(() => {
    const pages = (tripsPages?.pages || []) as Array<{
      trips?: SharedTripItem[];
      data?: { trips?: SharedTripItem[] };
    }>;
    return pages.flatMap((p) => p?.trips ?? p?.data?.trips ?? []);
  }, [tripsPages]);

  const sharedExpenses = useMemo<SharedExpenseItem[]>(() => {
    const pages = (expensesPages?.pages || []) as Array<{
      expenses?: SharedExpenseItem[];
      data?: { expenses?: SharedExpenseItem[] };
    }>;
    return pages.flatMap((p) => p?.expenses ?? p?.data?.expenses ?? []);
  }, [expensesPages]);

  const activities = useMemo<ActivityItem[]>(() => {
    const wrapped = activityRaw as { activities?: ActivityItem[] } | ActivityItem[] | undefined;
    if (Array.isArray(wrapped)) return wrapped;
    return wrapped?.activities || [];
  }, [activityRaw]);

  const mapMarkers = useMemo(() => {
    const markers: Array<{
      id: string;
      latitude: number;
      longitude: number;
      title: string;
      subtitle?: string;
    }> = [];
    sharedTrips.forEach((t) => {
      (t.stops || []).forEach((s, idx) => {
        const coords = s.coordinates?.coordinates;
        if (Array.isArray(coords) && coords.length === 2) {
          markers.push({
            id: `${t._id}_${idx}`,
            latitude: coords[1],
            longitude: coords[0],
            title: s.title || s.city || t.title,
            subtitle: t.title,
          });
        }
      });
    });
    return markers;
  }, [sharedTrips]);

  const hasCached = Boolean(profileRaw);

  if (profileLoading && !hasCached) {
    return (
      <div className="mx-auto max-w-5xl space-y-4">
        <Skeleton height={48} />
        <Skeleton height={180} />
        <Skeleton height={240} />
      </div>
    );
  }

  if (profileError && !profileRaw) {
    return (
      <RetryErrorState
        title="Unable to Load Person Profile"
        message="Could not fetch this companion's ledger and shared trips."
        onRetry={() => void refetchProfile()}
      />
    );
  }

  const handleRemoveFriend = () => {
    showConfirmDialog({
      title: 'Remove Friend?',
      message: `Remove ${displayName} from your friends list? Shared trip records remain unaffected.`,
      confirmLabel: 'Remove',
      destructive: true,
      onConfirm: () => {
        removeFriend.mutate(userId, {
          onSuccess: () => void refetchProfile(),
        });
      },
    });
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => router.back()}
          leftIcon={<AppIcon name="arrow-left" size={18} />}
        >
          Back
        </Button>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              router.push(
                `/finance/add?type=lent&personName=${encodeURIComponent(displayName)}&personUserId=${encodeURIComponent(userId)}`,
              )
            }
          >
            Record Loan / Borrow
          </Button>

          {profile?.friendshipStatus === 'friend' ? (
            <Button variant="danger" size="sm" onClick={handleRemoveFriend}>
              Remove Friend
            </Button>
          ) : profile?.friendshipStatus === 'pending_received' && profile.requestId ? (
            <Button
              variant="primary"
              size="sm"
              onClick={() => acceptFriendReq.mutate(profile.requestId || '')}
            >
              Accept Friend Request
            </Button>
          ) : profile?.friendshipStatus !== 'pending_sent' ? (
            <Button
              variant="primary"
              size="sm"
              onClick={() => sendFriendReq.mutate({ toUserId: userId })}
            >
              Add Friend
            </Button>
          ) : (
            <Badge variant="warning" size="sm">
              Request Pending
            </Badge>
          )}
        </div>
      </div>

      {/* Hero Card */}
      <GlassCard variant="prominent" padding="lg">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <span
              className="flex h-16 w-16 items-center justify-center rounded-full text-xl font-bold"
              style={{
                backgroundColor: 'var(--token-semantic-colors-accent-soft)',
                color: 'var(--token-semantic-colors-accent)',
              }}
            >
              {getInitials(displayName)}
            </span>
            <div>
              <Typography variant="h1" weight="bold" color="textPrimary">
                {displayName}
              </Typography>
              {person?.email && (
                <Typography variant="caption" color="textSecondary">
                  {person.email}
                </Typography>
              )}
              {personBio && (
                <Typography variant="body" color="textSecondary" className="mt-1">
                  {personBio}
                </Typography>
              )}
              {publicProfile?.role ? (
                <div className="mt-1.5 flex items-center gap-2">
                  <Badge variant="neutral" size="sm" label={publicProfile.role} />
                </div>
              ) : null}
            </div>
          </div>

          <div className="text-right tabular-nums">
            <Typography variant="caption" color="textSecondary">
              NET BALANCE
            </Typography>
            {rows.length === 0 && <p>Unavailable</p>}
            {rows.map(({ baseCurrency, netBalance }) => <p key={baseCurrency}
              className="text-2xl font-extrabold"
              style={{
                color:
                  netBalance >= 0
                    ? 'var(--token-semantic-colors-positive)'
                    : 'var(--token-semantic-colors-negative)',
              }}
            >
              {netBalance >= 0 ? '+' : '−'}
              {formatCurrency(Math.abs(netBalance), baseCurrency)} {baseCurrency}
            </p>)}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => router.push('/settlements')}
            >
              View Settlements
            </Button>
          </div>
        </div>
      </GlassCard>

      {/* Tabs */}
      <SegmentedTabs<PersonTab>
        tabs={[
          { key: 'overview', label: 'Overview' },
          { key: 'trips', label: `Shared Trips (${sharedTrips.length})` },
          { key: 'expenses', label: `Expenses (${sharedExpenses.length})` },
          { key: 'activity', label: 'Activity & Map' },
        ]}
        activeKey={activeTab}
        onChange={setActiveTab}
      />

      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 tabular-nums">
          <Card variant="outlined" padding="md">
            <Typography variant="caption" color="textSecondary">
              SHARED TRIPS
            </Typography>
            <Typography variant="h2" weight="bold" color="textPrimary" className="mt-1">
              {profile?.stats?.sharedTripsCount ?? sharedTrips.length}
            </Typography>
          </Card>
          <Card variant="outlined" padding="md">
            <Typography variant="caption" color="textSecondary">
              SHARED EXPENSES
            </Typography>
            <Typography variant="h2" weight="bold" color="textPrimary" className="mt-1">
              {profile?.stats?.sharedExpensesCount ?? sharedExpenses.length}
            </Typography>
          </Card>
          <Card variant="outlined" padding="md">
            <Typography variant="caption" color="textSecondary">
              SETTLEMENT STATUS
            </Typography>
            <Typography variant="body" weight="semibold" color="textPrimary" className="mt-1">
              {settlementOpts ? 'Up to date' : 'Active'}
            </Typography>
          </Card>

          {canManageRoles ? (
            <Card variant="outlined" padding="md" className="space-y-3 sm:col-span-3">
              <Typography variant="subtitle" weight="bold" color="textPrimary">
                Admin Role Management
              </Typography>
              <div className="flex flex-wrap items-center gap-3">
                <select
                  aria-label="Account role"
                  value={selectedRole}
                  onChange={(e) =>
                    setSelectedRole(
                      e.target.value as
                        | 'user'
                        | 'premium'
                        | 'business'
                        | 'customer'
                        | 'vendor'
                        | 'admin',
                    )
                  }
                  className="min-h-10 rounded-xl border bg-transparent px-3 text-sm"
                  style={{
                    borderColor: 'var(--token-semantic-colors-border-default)',
                    color: 'var(--token-semantic-colors-text-primary)',
                  }}
                >
                  <option value="user">user</option>
                  <option value="customer">customer</option>
                  <option value="premium">premium</option>
                  <option value="business">business</option>
                  <option value="vendor">vendor</option>
                  <option value="admin">admin</option>
                </select>
                <Button
                  variant="outline"
                  size="sm"
                  isLoading={upgradeRoleMutation.isPending}
                  onClick={() => {
                    showConfirmDialog({
                      title: 'Update User Role',
                      message: `Update ${displayName}'s role to "${selectedRole}"?`,
                      confirmLabel: 'Update Role',
                      onConfirm: () => {
                        void upgradeRoleMutation
                          .mutateAsync({ userId, role: selectedRole })
                          .then(() => {
                            showToast.success('Role updated', `${displayName} is now ${selectedRole}.`);
                            void refetchProfile();
                          })
                          .catch((err) =>
                            showToast.fromError(err, 'Could not update role'),
                          );
                      },
                    });
                  }}
                >
                  Update Role
                </Button>
              </div>
            </Card>
          ) : null}
        </div>
      )}

      {activeTab === 'trips' && (
        sharedTrips.length === 0 ? (
          <Card variant="outlined" padding="lg">
            <EmptyState
              icon="briefcase"
              title="No Shared Trips"
              description="Trips you both participate in will appear here."
            />
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {sharedTrips.map((t) => (
              <Card key={t._id} variant="outlined" padding="md">
                <button
                  type="button"
                  onClick={() => router.push(`/trips/${t._id}`)}
                  className="flex w-full items-center justify-between text-left"
                >
                  <div>
                    <Typography variant="body" weight="bold" color="textPrimary">
                      {t.title}
                    </Typography>
                    <Typography variant="caption" color="textSecondary">
                      {t.stops?.length || 0} stops · {t.baseCurrency || 'INR'}
                    </Typography>
                  </div>
                  <Badge variant="default" size="sm">
                    {(t.status || 'active').toUpperCase()}
                  </Badge>
                </button>
              </Card>
            ))}
          </div>
        )
      )}

      {activeTab === 'expenses' && (
        sharedExpenses.length === 0 ? (
          <Card variant="outlined" padding="lg">
            <EmptyState
              icon="receipt"
              title="No Shared Expenses"
              description="Expenses split with this companion will appear here."
            />
          </Card>
        ) : (
          <div className="space-y-3">
            {sharedExpenses.map((exp) => (
              <Card key={exp._id} variant="outlined" padding="md">
                <button
                  type="button"
                  onClick={() => router.push(`/expenses/${exp._id}`)}
                  className="flex w-full items-center justify-between text-left"
                >
                  <div>
                    <Typography variant="body" weight="semibold" color="textPrimary">
                      {exp.title}
                    </Typography>
                    <Typography variant="caption" color="textSecondary">
                      {formatDate(exp.date)} · {(exp.category || 'other').toUpperCase()}
                    </Typography>
                  </div>
                  <div className="text-right tabular-nums">
                    <Typography variant="body" weight="bold" color="textPrimary">
                      {formatCurrency(exp.amountLocal ?? exp.amountBase ?? 0, exp.localCurrency || 'INR')}
                    </Typography>
                    <Badge variant={exp.isSettled ? 'success' : 'warning'} size="sm">
                      {exp.isSettled ? 'Settled' : 'Pending'}
                    </Badge>
                  </div>
                </button>
              </Card>
            ))}
          </div>
        )
      )}

      {activeTab === 'activity' && (
        <div className="space-y-4">
          {mapMarkers.length > 0 && (
            <Card variant="outlined" padding="md" className="space-y-2">
              <Typography variant="h3" weight="bold" color="textPrimary">
                Shared Travel Map
              </Typography>
              <LeafletMap markers={mapMarkers} height={280} />
            </Card>
          )}

          <Card variant="outlined" padding="md" className="space-y-3">
            <Typography variant="h3" weight="bold" color="textPrimary">
              Recent Activity
            </Typography>
            {activities.length === 0 ? (
              <Typography variant="caption" color="textSecondary">
                No recent shared activity logged.
              </Typography>
            ) : (
              activities.map((item, idx) => (
                <div
                  key={item._id || idx}
                  className="border-b py-2 last:border-b-0"
                  style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
                >
                  <Typography variant="body" weight="medium" color="textPrimary">
                    {item.title || item.description || 'Shared update'}
                  </Typography>
                  {item.createdAt && (
                    <Typography variant="caption" color="textSecondary">
                      {formatDate(item.createdAt)}
                    </Typography>
                  )}
                </div>
              ))
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
