'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { RegionalSettingsCard } from '@/components/regional/RegionalSettingsCard';
import { useAuth } from '@/features/auth/AuthContext';
import { useVerifyUpi } from '@/hooks/useAuth';
import { useQuickStats } from '@/hooks/useAnalytics';
import { useEntitlements } from '@/hooks/useEntitlements';
import {
  useLinkedAccounts,
  useUserProfile,
  useUserStats,
} from '@/hooks/useUsers';
import { formatCurrency } from '@/lib/formatters';
import { getUserActiveMode, getUserRoles, isAdminUser } from '@/lib/roleHelpers';
import { appAlert, showConfirmDialog } from '@/stores/dialog.store';
import {
  getRegionMeta,
  useRegionStore,
} from '@/stores/region.store';
import { showToast } from '@/stores/toast.store';
import { PwaInstallButton } from '@/components/pwa/PwaSupport';
import { CardPattern } from '@/landing/lib/ui';
import { AppIcon, type AppIconName } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { ProgressBar } from '@/design-system/components/Feedback';
import { GlassCard } from '@/design-system/components/GlassCard';
import { Modal } from '@/design-system/components/Modal';
import { ModeSwitch } from '@/design-system/components/ModeSwitch';
import { Avatar } from '@/design-system/components/Primitives';
import { Typography } from '@/design-system/components/Typography';

function MenuRow({
  icon,
  title,
  sub,
  onPress,
  rightText,
  destructive = false,
}: {
  icon: AppIconName;
  title: string;
  sub?: string;
  onPress: () => void;
  rightText?: string;
  destructive?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onPress}
      className="w-full flex items-center justify-between gap-3 rounded-2xl px-3 -mx-3 py-3 text-left transition-colors duration-200 hover:bg-[color-mix(in_oklab,var(--token-semantic-colors-interaction-primary-default)_10%,transparent)] cursor-pointer"
    >
      <div className="flex items-center gap-3 min-w-0">
        <div
          className="inline-flex items-center justify-center rounded-2xl p-2.5 shrink-0"
          style={{
            backgroundColor: destructive
              ? 'var(--token-semantic-colors-feedback-error-background)'
              : 'var(--token-semantic-colors-interaction-primary-soft)',
            color: destructive
              ? 'var(--token-semantic-colors-feedback-danger)'
              : 'var(--token-semantic-colors-interaction-primary-default)',
          }}
        >
          <AppIcon name={icon} size={18} />
        </div>
        <div className="min-w-0">
          <Typography
            variant="bodySm"
            weight="semibold"
            color={destructive ? 'danger' : 'textPrimary'}
            truncate
          >
            {title}
          </Typography>
          {sub ? (
            <Typography variant="caption" color="textSecondary" truncate>
              {sub}
            </Typography>
          ) : null}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {rightText ? (
          <Typography variant="caption" color="textTertiary">
            {rightText}
          </Typography>
        ) : null}
        <AppIcon
          name="chevron-right"
          size={16}
          color="var(--token-semantic-colors-text-tertiary)"
        />
      </div>
    </button>
  );
}

export function ProfileClient() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user: authUser, logout, switchActiveMode } = useAuth();
  const { data: freshProfile } = useUserProfile();
  const { data: userStats } = useUserStats();
  const { data: linkedAccounts } = useLinkedAccounts();
  const user = freshProfile ?? authUser;
  const { data: quickStatsData } = useQuickStats();
  const { mutate: verifyUpi, isPending: isVerifying } = useVerifyUpi();
  const { planName, isPaid, getLimitStatus } = useEntitlements();

  const [showRegionModal, setShowRegionModal] = useState(false);
  const [showAboutModal, setShowAboutModal] = useState(false);

  const regionCode = useRegionStore((s) => s.regionCode);
  const language = useRegionStore((s) => s.language);
  const currency = useRegionStore((s) => s.currency);
  const timezone = useRegionStore((s) => s.timezone);
  const activeRegion = getRegionMeta(regionCode);
  void queryClient;

  const userRoles = useMemo(() => getUserRoles(user), [user]);
  const activeMode = useMemo(() => getUserActiveMode(user), [user]);
  const hasVendorRole = userRoles.includes('vendor');
  const isAdmin = useMemo(() => isAdminUser(user), [user]);
  const tripsStatus = getLimitStatus('trips');

  const statsPayload = (quickStatsData ?? {}) as {
    data?: {
      activeTrips?: number;
      thisMonth?: { total?: number };
    };
    activeTrips?: number;
    thisMonth?: { total?: number };
  };
  const stats = statsPayload.data ?? statsPayload;

  const displayName = user?.displayName || user?.name || 'Traveler';
  const avatarUrl = user?.avatar || user?.photoURL || undefined;
  const upiId = user?.bankingDetails?.upiId || user?.upiId;
  const upiVerified = Boolean(user?.bankingDetails?.upiVerified || user?.upiVerified);

  const handleVerifyUpi = () => {
    if (!upiId) {
      showConfirmDialog({
        title: 'No UPI ID',
        message: 'Please set your UPI ID first',
        cancelLabel: 'Cancel',
        confirmLabel: 'Set UPI',
        onConfirm: () => router.push('/profile/banking'),
      });
      return;
    }

    verifyUpi(undefined, {
      onSuccess: (verified) => {
        appAlert(
          verified ? 'Verified' : 'Failed',
          verified
            ? 'Your UPI ID is verified'
            : 'Verification failed. Try again.',
        );
      },
      onError: (err) => {
        showToast.fromError(err, 'UPI Verification Failed');
      },
    });
  };

  const handleSignOut = () => {
    showConfirmDialog({
      title: 'Sign Out',
      message: 'Are you sure you want to sign out of this browser session?',
      confirmLabel: 'Sign Out',
      destructive: true,
      onConfirm: () => {
        void logout().then(() => router.replace('/login'));
      },
    });
  };

  return (
    <div className="space-y-6">
      <GlassCard
        padding="lg"
        variant="prominent"
        className="relative overflow-hidden rounded-[1.75rem] flex flex-wrap items-center justify-between gap-4"
      >
        <CardPattern kind="sun" className="opacity-65" />
        <div className="relative z-10 space-y-1">
          <span
            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em]"
            style={{
              backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
              color: 'var(--token-semantic-colors-interaction-primary-default)',
            }}
          >
            <AppIcon name="user" size={11} />
            <span>Account Workspace</span>
          </span>
          <Typography variant="h1" weight="bold" color="textPrimary">
            Account &amp; Profile
          </Typography>
          <Typography variant="bodySm" color="textSecondary">
            Manage your traveler identity, workspace mode, security, and preferences
          </Typography>
        </div>

        <Button
          variant="primary"
          size="sm"
          className="relative z-10"
          onClick={() => router.push('/profile/edit')}
          leftIcon={<AppIcon name="edit" size={16} />}
        >
          Edit Profile
        </Button>
      </GlassCard>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Hero Card, Mode Switcher, Subscription, UPI */}
        <div className="lg:col-span-5 space-y-5">
          <GlassCard padding="lg" variant="prominent" className="relative overflow-hidden rounded-[1.6rem] space-y-5">
            <CardPattern kind="waves" className="opacity-60" />
            <div className="relative z-10 flex items-center gap-4">
              <Avatar
                url={avatarUrl}
                fallback={displayName.charAt(0).toUpperCase()}
                size="lg"
                online
              />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Typography variant="h3" weight="bold" color="textPrimary" truncate>
                    {displayName}
                  </Typography>
                  {upiVerified ? (
                    <Badge variant="verified" label="Verified" />
                  ) : null}
                </div>
                <Typography variant="caption" color="textSecondary" truncate>
                  {user?.email || ''}
                </Typography>
                <div className="flex items-center gap-1.5">
                  <AppIcon
                    name="calendar"
                    size={12}
                    color="var(--token-semantic-colors-text-tertiary)"
                  />
                  <Typography variant="caption" color="textTertiary">
                    Joined{' '}
                    {user?.createdAt
                      ? new Date(user.createdAt).toLocaleDateString('en-US', {
                          month: 'short',
                          year: 'numeric',
                        })
                      : '2026'}
                  </Typography>
                </div>
              </div>
            </div>

            <div className="relative z-10 grid grid-cols-3 gap-2.5 pt-2 text-center">
              <div
                className="rounded-2xl px-2.5 py-3 border"
                style={{
                  borderColor: 'var(--token-semantic-colors-border-subtle)',
                  backgroundColor:
                    'color-mix(in oklab, var(--token-semantic-colors-interaction-primary-default) 6%, var(--token-semantic-colors-surface-sunken))',
                }}
              >
                <Typography variant="subtitle" weight="bold" color="textPrimary">
                  {stats?.activeTrips ?? 0}
                </Typography>
                <Typography variant="caption" color="textTertiary">
                  ACTIVE TRIPS
                </Typography>
              </div>
              <div
                className="rounded-2xl px-2.5 py-3 border"
                style={{
                  borderColor: 'var(--token-semantic-colors-border-subtle)',
                  backgroundColor:
                    'color-mix(in oklab, var(--token-semantic-colors-interaction-primary-default) 6%, var(--token-semantic-colors-surface-sunken))',
                }}
              >
                <Typography variant="subtitle" weight="bold" color="textPrimary">
                  {formatCurrency(
                    stats?.thisMonth?.total ?? 0,
                    (stats as { baseCurrency?: string } | undefined)?.baseCurrency ||
                      currency ||
                      'INR',
                  )}
                </Typography>
                <Typography variant="caption" color="textTertiary">
                  THIS MONTH
                </Typography>
              </div>
              <div
                className="rounded-2xl px-2.5 py-3 border"
                style={{
                  borderColor: 'var(--token-semantic-colors-border-subtle)',
                  backgroundColor:
                    'color-mix(in oklab, var(--token-semantic-colors-interaction-primary-default) 6%, var(--token-semantic-colors-surface-sunken))',
                }}
              >
                <Typography variant="subtitle" weight="bold" color="textPrimary">
                  {typeof (userStats as { totalExpenses?: number } | undefined)?.totalExpenses === 'number'
                    ? (userStats as { totalExpenses: number }).totalExpenses
                    : 'Awards'}
                </Typography>
                {typeof (userStats as { totalExpenses?: number } | undefined)?.totalExpenses === 'number' ? (
                  <Typography variant="caption" color="textTertiary">
                    EXPENSES ({(userStats as { totalGroups?: number }).totalGroups ?? 0} TRIPS)
                  </Typography>
                ) : (
                  <button
                    type="button"
                    onClick={() => router.push('/achievements')}
                    className="text-xs font-semibold underline cursor-pointer"
                    style={{ color: 'var(--token-semantic-colors-text-link)' }}
                  >
                    View All
                  </button>
                )}
              </div>
            </div>

            {linkedAccounts ? (
              <div
                className="relative z-10 flex flex-wrap items-center gap-1.5 border-t pt-3"
                style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
              >
                <Typography variant="caption" color="textTertiary">
                  Linked:
                </Typography>
                {linkedAccounts.email?.email ? (
                  <Badge
                    variant={linkedAccounts.email.verified ? 'verified' : 'neutral'}
                    size="sm"
                    label={linkedAccounts.email.verified ? 'Email Verified' : 'Email'}
                  />
                ) : null}
                {linkedAccounts.google?.linked ? (
                  <Badge variant="info" size="sm" label="Google" />
                ) : null}
                {linkedAccounts.apple?.linked ? (
                  <Badge variant="neutral" size="sm" label="Apple" />
                ) : null}
              </div>
            ) : null}
          </GlassCard>

          <GlassCard padding="lg" className="relative overflow-hidden rounded-[1.6rem] space-y-4">
            <CardPattern kind="dunes" className="opacity-50" />
            <div className="relative z-10 flex items-center justify-between gap-2">
              <Typography variant="subtitle" weight="bold" color="textPrimary">
                Account Mode &amp; Roles
              </Typography>
              <div className="flex flex-wrap gap-1.5">
                {userRoles.map((role) => (
                  <Badge key={role} variant="neutral" label={role.toUpperCase()} />
                ))}
              </div>
            </div>

            <div className="relative z-10 space-y-3">
              <ModeSwitch />

              {hasVendorRole && activeMode !== 'vendor' ? (
              <Button
                variant="outline"
                size="sm"
                fullWidth
                onClick={async () => {
                  try {
                    await switchActiveMode('vendor');
                    router.push('/vendor');
                  } catch (error) {
                    showToast.error(
                      'Could not switch modes',
                      error instanceof Error ? error.message : 'Please try again.',
                    );
                  }
                }}
                rightIcon={<AppIcon name="chevron-right" size={14} />}
              >
                Open Business Home
              </Button>
            ) : null}

            {isAdmin ? (
                <Button
                  variant="secondary"
                  size="sm"
                  fullWidth
                  onClick={() => router.push('/admin')}
                  leftIcon={<AppIcon name="shield-check" size={16} />}
                >
                  Open Admin Console
                </Button>
              ) : null}
            </div>
          </GlassCard>

          <GlassCard padding="lg" className="relative overflow-hidden rounded-[1.6rem] space-y-4">
            <CardPattern kind="rings" className="opacity-50" />
            <div className="relative z-10 flex items-center justify-between gap-2">
              <Typography variant="subtitle" weight="bold" color="textPrimary">
                Membership &amp; Plan
              </Typography>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => router.push('/plans')}
              >
                {isPaid ? 'Manage' : 'Upgrade'}
              </Button>
            </div>

            <div className="flex items-center justify-between gap-2">
              <Badge
                variant={isPaid ? 'verified' : 'warning'}
                label={planName.toUpperCase()}
              />
              <Typography variant="caption" color="textSecondary">
                {isPaid ? 'Active Subscription' : 'Free Tier'}
              </Typography>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <Typography variant="caption" color="textSecondary">
                  Trips Created
                </Typography>
                <Typography variant="caption" weight="bold" color="textPrimary">
                  {tripsStatus.used} /{' '}
                  {tripsStatus.total === null ? 'Unlimited' : tripsStatus.total}
                </Typography>
              </div>
              <ProgressBar
                progress={
                  tripsStatus.total === null ? 1 : tripsStatus.percent / 100
                }
                variant={
                  tripsStatus.isReached
                    ? 'danger'
                    : tripsStatus.isApproaching
                      ? 'warning'
                      : 'accent'
                }
              />
            </div>
          </GlassCard>

          <GlassCard padding="lg" className="relative overflow-hidden rounded-[1.6rem] space-y-3">
            <CardPattern kind="sun" flip className="opacity-45" />
            <div className="relative z-10 flex items-center justify-between gap-2">
              <Typography variant="subtitle" weight="bold" color="textPrimary">
                Banking &amp; UPI
              </Typography>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => router.push('/profile/banking')}
              >
                Configure
              </Button>
            </div>
            <Typography variant="bodySm" color="textPrimary">
              {upiId || 'No UPI ID saved yet'}
            </Typography>
            <Button
              variant="outline"
              size="sm"
              loading={isVerifying}
              onClick={handleVerifyUpi}
              leftIcon={<AppIcon name="check-circle" size={16} />}
            >
              {upiVerified ? 'Re-verify UPI' : 'Verify UPI ID'}
            </Button>
          </GlassCard>
        </div>

        {/* Right Column: Settings & Account Directory */}
        <div className="lg:col-span-7 space-y-5">
          <GlassCard padding="lg" className="relative overflow-hidden rounded-[1.6rem] space-y-2">
            <CardPattern kind="waves" flip className="opacity-40" />
            <Typography variant="overline" weight="bold" color="textTertiary" className="relative z-10">
              WORKSPACE &amp; DISCOVERY
            </Typography>
            <div className="relative z-10 divide-y" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
              <MenuRow
                icon="bar-chart-2"
                title="Traveler Dashboard & Analytics"
                sub="Summary metrics, categories & monthly recaps"
                onPress={() => router.push('/profile/dashboard')}
              />
              <MenuRow
                icon="palette"
                title="Appearance & Themes"
                sub="14 theme presets, card styles & custom wallpaper"
                onPress={() => router.push('/appearance')}
              />
              <MenuRow
                icon="globe"
                title="Region, Language & Currency"
                sub={`${activeRegion.flag} ${activeRegion.label} · ${currency} · ${language.toUpperCase()} · ${timezone}`}
                onPress={() => setShowRegionModal(true)}
              />
              <MenuRow
                icon="users"
                title="Friends & Companions"
                sub="Manage contacts, requests & trip buddies"
                onPress={() => router.push('/friends')}
              />
              <MenuRow
                icon="award"
                title="Achievements"
                sub="Milestones unlocked across trips & splits"
                onPress={() => router.push('/achievements')}
              />
            </div>
          </GlassCard>

          <GlassCard padding="lg" className="relative overflow-hidden rounded-[1.6rem] space-y-2">
            <CardPattern kind="rings" flip className="opacity-40" />
            <Typography variant="overline" weight="bold" color="textTertiary" className="relative z-10">
              SECURITY &amp; PRIVACY
            </Typography>
            <div className="relative z-10 divide-y" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
              <MenuRow
                icon="lock"
                title="Privacy & Data Preferences"
                sub="Visibility, notifications & data export"
                onPress={() => router.push('/privacy')}
              />
              <MenuRow
                icon="sparkles"
                title="AI & MCP Access"
                sub="Connected AI assistants, trip permissions & audit logs"
                onPress={() => router.push('/settings/integrations/mcp')}
              />
              <MenuRow
                icon="shield-check"
                title="Two-Factor Authentication"
                sub={
                  user?.twoFactorEnabled
                    ? 'Authenticator app enabled'
                    : 'Protect sign-in with 6-digit TOTP codes'
                }
                rightText={user?.twoFactorEnabled ? 'On' : 'Off'}
                onPress={() => router.push('/profile/two-factor')}
              />
              <MenuRow
                icon="sliders"
                title={user?.hasPassword === false ? 'Set Password' : 'Change Password'}
                sub="Update password or revoke other signed-in devices"
                onPress={() => router.push('/profile/change-password')}
              />
              <MenuRow
                icon="smartphone"
                title="Active Sessions"
                sub="Review signed-in browsers and mobile devices"
                onPress={() => router.push('/profile/sessions')}
              />
            </div>
          </GlassCard>

          <GlassCard padding="lg" className="relative overflow-hidden rounded-[1.6rem] space-y-2">
            <CardPattern kind="dunes" className="opacity-40" />
            <Typography variant="overline" weight="bold" color="textTertiary" className="relative z-10">
              SUPPORT &amp; ACCOUNT
            </Typography>
            <div className="relative z-10 divide-y" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
              <MenuRow
                icon="star"
                title="My Reviews"
                sub="Reviews submitted for stays & local experiences"
                onPress={() => router.push('/profile/reviews')}
              />
              <MenuRow
                icon="help-circle"
                title="Send Feedback"
                sub="Report a bug or suggest a Wakeru feature"
                onPress={() => router.push('/profile/feedback')}
              />
              <MenuRow
                icon="info"
                title="About Wakeru"
                sub="App details & release information"
                onPress={() => setShowAboutModal(true)}
              />
              <div className="py-2.5">
                <PwaInstallButton className="w-full" />
              </div>
              <MenuRow
                icon="log-out"
                title="Sign Out"
                sub="Sign out of this browser session"
                onPress={handleSignOut}
                destructive
              />
            </div>
          </GlassCard>
        </div>
      </div>

      {/* Region Modal */}
      <Modal
        isOpen={showRegionModal}
        onClose={() => setShowRegionModal(false)}
        title="Region, Language & Currency"
        size="md"
      >
        <div className="space-y-4">
          <RegionalSettingsCard compact />
          <div className="flex justify-end">
            <Button variant="primary" size="sm" onClick={() => setShowRegionModal(false)}>
              Done
            </Button>
          </div>
        </div>
      </Modal>

      {/* About Modal */}
      <Modal
        isOpen={showAboutModal}
        onClose={() => setShowAboutModal(false)}
        title="About Wakeru"
        size="sm"
      >
        <div className="space-y-3">
          <Typography variant="bodySm" color="textSecondary">
            Wakeru Web brings faithful multi-currency travel splitting, deterministic minor-unit debt simplification, and integrated personal budgeting to the browser.
          </Typography>
          <Button variant="primary" fullWidth onClick={() => setShowAboutModal(false)}>
            Close
          </Button>
        </div>
      </Modal>
    </div>
  );
}
