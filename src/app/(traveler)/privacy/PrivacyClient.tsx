'use client';

import React, { useId, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/features/auth/AuthContext';
import { useDeleteAccount, useUpdateFcmToken } from '@/hooks/useAuth';
import { useAppRelease } from '@/hooks/useAppRelease';
import { useSyncPull, useSyncPush, useSyncStatus } from '@/hooks/useSync';
import {
  useDeactivateAccount,
  useDeleteUserAccount,
  useLinkedAccounts,
  useReactivateAccount,
  useRegisterFcmToken,
  useUpdateUserProfile,
  useUserPreferences,
} from '@/hooks/useUsers';
import { getInitials } from '@/lib/formatters';
import { showConfirmDialog } from '@/stores/dialog.store';
import { showToast } from '@/stores/toast.store';
import { AppIcon, type AppIconName } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { PageHeroBanner } from '@/design-system/components/PageHeroBanner';
import { Typography } from '@/design-system/components/Typography';

function PrivacySwitchRow({
  label,
  description,
  checked,
  disabled = false,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  const switchId = useId();

  return (
    <div className="flex items-start justify-between gap-4 py-3 first:pt-1 last:pb-1">
      <label
        htmlFor={switchId}
        className={`min-w-0 flex-1 space-y-0.5 ${
          disabled ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'
        }`}
      >
        <Typography variant="bodySm" weight="semibold" color="textPrimary" className="block">
          {label}
        </Typography>
        {description ? (
          <Typography variant="caption" color="textSecondary" className="block">
            {description}
          </Typography>
        ) : null}
      </label>

      <button
        id={switchId}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => {
          if (!disabled) onChange(!checked);
        }}
        className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
          disabled ? 'cursor-not-allowed opacity-65' : 'cursor-pointer'
        }`}
        style={{
          outlineColor: 'var(--token-semantic-colors-focus-ring)',
          backgroundColor: checked
            ? 'var(--token-semantic-colors-interaction-primary-default)'
            : 'var(--token-semantic-colors-surface-sunken)',
          borderColor: checked
            ? 'var(--token-semantic-colors-interaction-primary-default)'
            : 'var(--token-semantic-colors-border-strong)',
        }}
      >
        <span
          aria-hidden="true"
          className="inline-block h-4 w-4 rounded-full transition-transform"
          style={{
            transform: checked ? 'translateX(1.375rem)' : 'translateX(0.2rem)',
            backgroundColor: checked
              ? 'var(--token-semantic-colors-interaction-on-primary)'
              : 'var(--token-semantic-colors-text-tertiary)',
          }}
        />
      </button>
    </div>
  );
}

export function PrivacyClient() {
  const router = useRouter();
  const { user, logout } = useAuth();
  const { displayLabel: webReleaseLabel } = useAppRelease('web');
  const {
    data: syncStatus,
    isFetching: isFetchingSync,
    refetch: refetchSyncStatus,
  } = useSyncStatus();
  const { mutateAsync: pullSync, isPending: isPullingSync } = useSyncPull();
  const { mutateAsync: pushSync, isPending: isPushingSync } = useSyncPush();
  const { data: fetchedPreferences } = useUserPreferences();
  const { data: linkedAccounts } = useLinkedAccounts();
  const { mutate: updatePreferences } = useUpdateUserProfile();
  const { mutate: deactivateAccount, isPending: isDeactivating } =
    useDeactivateAccount();
  const { mutateAsync: deleteAccount, isPending: isDeletingAuth } = useDeleteAccount();
  const { mutateAsync: deleteUserAccount, isPending: isDeletingUser } =
    useDeleteUserAccount();
  const isDeleting = isDeletingAuth || isDeletingUser;
  const { mutate: reactivateAccount, isPending: isReactivating } =
    useReactivateAccount();
  const { mutateAsync: updateFcmToken, isPending: isUpdatingFcm } =
    useUpdateFcmToken();
  const { mutateAsync: registerUserFcmToken } = useRegisterFcmToken();

  const prefs = (fetchedPreferences ?? user?.preferences) as
    | {
        discoverableByEmail?: boolean;
        analyticsOptIn?: boolean;
        marketingEmails?: boolean;
        notifications?: { push?: boolean; email?: boolean };
      }
    | undefined;

  const [discoverableOverride, setDiscoverableOverride] = useState<boolean | null>(
    null,
  );
  const [analyticsOverride, setAnalyticsOverride] = useState<boolean | null>(
    null,
  );
  const [marketingOverride, setMarketingOverride] = useState<boolean | null>(
    null,
  );
  const [pushOverride, setPushOverride] = useState<boolean | null>(null);

  const discoverableByEmail =
    discoverableOverride ?? prefs?.discoverableByEmail ?? true;
  const analyticsOptIn = analyticsOverride ?? prefs?.analyticsOptIn ?? false;
  const marketingEmails = marketingOverride ?? prefs?.marketingEmails ?? false;
  const pushEnabled = pushOverride ?? prefs?.notifications?.push ?? false;

  const accountName =
    user?.displayName ||
    (user as { name?: string } | null | undefined)?.name ||
    'Traveler';

  const isLifecycleBusy = isDeactivating || isReactivating || isDeleting;

  const persistToggle = (
    key: 'discoverableByEmail' | 'analyticsOptIn' | 'marketingEmails' | 'notifications',
    nextValue: boolean,
    customPayload?: Record<string, unknown>,
  ) => {
    updatePreferences(customPayload ?? { [key]: nextValue }, {
      onSuccess: () => {
        showToast.success('Saved', 'Privacy preference updated.');
      },
      onError: (err: unknown) => {
        if (key === 'discoverableByEmail') setDiscoverableOverride(null);
        else if (key === 'analyticsOptIn') setAnalyticsOverride(null);
        else if (key === 'marketingEmails') setMarketingOverride(null);
        else if (key === 'notifications') setPushOverride(null);

        showToast.error(
          'Update Failed',
          err instanceof Error ? err.message : 'Unable to save privacy setting.',
        );
      },
    });
  };

  const handleToggleBrowserPush = async (next: boolean) => {
    if (
      next &&
      typeof window !== 'undefined' &&
      'Notification' in window
    ) {
      try {
        const perm = await Notification.requestPermission();
        if (perm === 'denied') {
          setPushOverride(false);
          showToast.warning(
            'Browser Alerts Blocked',
            'Notifications are blocked in your browser site settings. Allow notifications and try again.',
          );
          return;
        }
        if (perm === 'granted' && 'serviceWorker' in navigator) {
          const reg = await navigator.serviceWorker.getRegistration();
          const sub = await reg?.pushManager?.getSubscription();
          if (sub?.endpoint) {
            await Promise.allSettled([
              updateFcmToken(sub.endpoint),
              registerUserFcmToken(sub.endpoint),
            ]);
          }
        }
      } catch {
        // Fallback cleanly to persisting notification preference
      }
    }

    setPushOverride(next);
    persistToggle('notifications', next, {
      notifications: { ...(prefs?.notifications ?? {}), push: next },
    });
  };

  const handleDeactivate = () => {
    showConfirmDialog({
      title: 'Deactivate Account?',
      message: 'Your profile will be hidden until you reactivate by signing back in.',
      confirmLabel: 'Deactivate',
      destructive: true,
      onConfirm: () => {
        deactivateAccount('User requested temporary deactivation', {
          onSuccess: async () => {
            showToast.info('Account Deactivated', 'You have been signed out.');
            await logout();
            router.replace('/login');
          },
          onError: (err) => {
            showToast.fromError(err, 'Could not deactivate account');
          },
        });
      },
    });
  };

  const handleDeleteAccount = () => {
    showConfirmDialog({
      title: 'Delete Account Permanently?',
      message:
        'This action permanently deletes your account credentials and personal profile. Outstanding settlements may prevent deletion until cleared.',
      confirmLabel: 'Delete Permanently',
      destructive: true,
      onConfirm: async () => {
        try {
          try {
            await deleteAccount(undefined);
          } catch (authDeleteErr) {
            await deleteUserAccount().catch(() => {
              throw authDeleteErr;
            });
          }
          showToast.info('Account Deleted', 'Your account has been permanently removed.');
          await logout();
          router.replace('/login');
        } catch (err: unknown) {
          showToast.error(
            'Cannot Delete Account',
            err instanceof Error ? err.message : 'Please resolve open balances first.',
          );
        }
      },
    });
  };

  const authRoutes: Array<{
    href: string;
    icon: AppIconName;
    title: string;
    subtitle: string;
    badge?: { label: string; variant: 'success' | 'warning' };
  }> = [
    {
      href: '/profile/change-password',
      icon: 'lock',
      title: 'Password & Sign-In Credentials',
      subtitle: user?.hasPassword
        ? 'Change your account password'
        : 'Set a password for email sign-in',
      badge: {
        label: user?.hasPassword ? 'Configured' : 'Not set',
        variant: user?.hasPassword ? 'success' : 'warning',
      },
    },
    {
      href: '/profile/two-factor',
      icon: 'shield-check',
      title: 'Two-Factor Authentication (2FA)',
      subtitle: 'Configure authenticator TOTP & backup recovery codes',
    },
    {
      href: '/profile/sessions',
      icon: 'globe',
      title: 'Active Sessions & Trusted Devices',
      subtitle: 'Inspect or revoke signed-in browsers and phones',
    },
  ];

  const formattedServerPing = (() => {
    if (!syncStatus?.serverTime) return 'Not checked yet';
    const dt = new Date(syncStatus.serverTime);
    return Number.isNaN(dt.getTime()) ? 'Not checked yet' : dt.toLocaleString();
  })();

  return (
    <div className="w-full space-y-5">
      <PageHeroBanner
        eyebrow="ACCOUNT & PRIVACY"
        title="Privacy & Security"
        subtitle="Manage authentication protection, discoverability, cloud sync, and account data controls."
      />

      {/* Active Session Identity Card */}
      <Card variant="outlined" padding="md">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <span
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border text-sm font-bold"
              style={{
                borderColor: 'var(--token-semantic-colors-border-subtle)',
                backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
                color: 'var(--token-semantic-colors-interaction-primary-default)',
              }}
            >
              {getInitials(accountName)}
            </span>
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <Typography variant="body" weight="bold" color="textPrimary" truncate>
                  {accountName}
                </Typography>
                <Badge variant="success" size="sm">
                  ACTIVE SESSION
                </Badge>
                {webReleaseLabel ? (
                  <Badge variant="neutral" size="sm">
                    {webReleaseLabel}
                  </Badge>
                ) : null}
              </div>
              <Typography variant="caption" color="textSecondary" truncate>
                {user?.email || 'No email registered'}
              </Typography>
            </div>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={() => router.push('/profile/sessions')}
            rightIcon={<AppIcon name="arrow-right" size={14} />}
          >
            Manage Devices
          </Button>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Authentication & Access */}
        <Card variant="outlined" padding="md" className="space-y-3">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="grid h-8 w-8 shrink-0 place-items-center border"
              style={{
                borderRadius: 'var(--token-semantic-radii-control)',
                borderColor: 'var(--token-semantic-colors-border-subtle)',
                backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
                color: 'var(--token-semantic-colors-interaction-primary-default)',
              }}
            >
              <AppIcon name="shield-check" size={16} />
            </span>
            <div>
              <Typography variant="h3" weight="bold" color="textPrimary">
                Authentication &amp; Access
              </Typography>
              <Typography variant="caption" color="textSecondary">
                Credentials, 2FA protection &amp; active devices
              </Typography>
            </div>
          </div>

          <div>
            {authRoutes.map((item, idx) => (
              <button
                key={item.href}
                type="button"
                onClick={() => router.push(item.href)}
                className="flex w-full cursor-pointer items-center justify-between gap-3 px-2 py-3 text-left transition-colors hover:bg-surface-muted"
                style={{
                  borderRadius: 'var(--token-semantic-radii-control)',
                  ...(idx > 0
                    ? { borderTop: '1px solid var(--token-semantic-colors-border-subtle)' }
                    : {}),
                }}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="grid h-9 w-9 shrink-0 place-items-center border"
                    style={{
                      borderRadius: 'var(--token-semantic-radii-control)',
                      borderColor: 'var(--token-semantic-colors-border-subtle)',
                      backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                      color: 'var(--token-semantic-colors-text-secondary)',
                    }}
                  >
                    <AppIcon name={item.icon} size={15} />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Typography variant="bodySm" weight="semibold" color="textPrimary" truncate>
                        {item.title}
                      </Typography>
                      {item.badge ? (
                        <Badge variant={item.badge.variant} size="sm">
                          {item.badge.label}
                        </Badge>
                      ) : null}
                    </div>
                    <Typography variant="caption" color="textSecondary" truncate>
                      {item.subtitle}
                    </Typography>
                  </div>
                </div>
                <AppIcon
                  name="chevron-right"
                  size={16}
                  className="shrink-0"
                  color="var(--token-semantic-colors-text-tertiary)"
                />
              </button>
            ))}
          </div>
        </Card>

        {/* Privacy Preferences */}
        <Card variant="outlined" padding="md" className="flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              <span
                aria-hidden="true"
                className="grid h-8 w-8 shrink-0 place-items-center border"
                style={{
                  borderRadius: 'var(--token-semantic-radii-control)',
                  borderColor: 'var(--token-semantic-colors-border-subtle)',
                  backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                  color: 'var(--token-semantic-colors-interaction-primary-default)',
                }}
              >
                <AppIcon name="lock" size={16} />
              </span>
              <div>
                <Typography variant="h3" weight="bold" color="textPrimary">
                  Privacy Preferences
                </Typography>
                <Typography variant="caption" color="textSecondary">
                  Discoverability, insights &amp; alert permissions
                </Typography>
              </div>
            </div>

            <div>
              <PrivacySwitchRow
                checked={discoverableByEmail}
                onChange={(next) => {
                  setDiscoverableOverride(next);
                  persistToggle('discoverableByEmail', next);
                }}
                label="Allow companions to find me by email"
                description="Let friends look up your profile when adding trip members."
              />

              <div style={{ borderTop: '1px solid var(--token-semantic-colors-border-subtle)' }}>
                <PrivacySwitchRow
                  checked={analyticsOptIn}
                  onChange={(next) => {
                    setAnalyticsOverride(next);
                    persistToggle('analyticsOptIn', next);
                  }}
                  label="Enable personalized spending insights"
                  description="Generate category trends and trip budget summaries."
                />
              </div>

              <div style={{ borderTop: '1px solid var(--token-semantic-colors-border-subtle)' }}>
                <PrivacySwitchRow
                  checked={marketingEmails}
                  onChange={(next) => {
                    setMarketingOverride(next);
                    persistToggle('marketingEmails', next);
                  }}
                  label="Receive product feature updates"
                  description="Occasional release highlights and travel planning tips."
                />
              </div>

              <div style={{ borderTop: '1px solid var(--token-semantic-colors-border-subtle)' }}>
                <PrivacySwitchRow
                  checked={pushEnabled}
                  disabled={isUpdatingFcm}
                  onChange={(next) => {
                    void handleToggleBrowserPush(next);
                  }}
                  label={
                    isUpdatingFcm
                      ? 'Syncing push notification settings...'
                      : 'Enable browser & push alerts'
                  }
                  description="Get notified when expenses or settlements are added."
                />
              </div>
            </div>
          </div>

          {linkedAccounts ? (
            <div
              className="flex flex-wrap items-center gap-2 border-t pt-3 text-xs"
              style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
            >
              <span style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                Linked Providers:
              </span>
              {linkedAccounts.email?.email ? (
                <Badge variant="neutral" size="sm" label={linkedAccounts.email.email} />
              ) : null}
              {linkedAccounts.google?.linked ? (
                <Badge variant="info" size="sm" label="Google" />
              ) : null}
              {linkedAccounts.apple?.linked ? (
                <Badge variant="neutral" size="sm" label="Apple" />
              ) : null}
            </div>
          ) : null}
        </Card>

        {/* Cloud Sync & Diagnostics */}
        <Card variant="outlined" padding="md" className="space-y-3.5 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                aria-hidden="true"
                className="grid h-9 w-9 shrink-0 place-items-center border"
                style={{
                  borderRadius: 'var(--token-semantic-radii-control)',
                  borderColor: 'var(--token-semantic-colors-border-subtle)',
                  backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
                  color: 'var(--token-semantic-colors-interaction-primary-default)',
                }}
              >
                <AppIcon name="refresh-cw" size={16} />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Typography variant="h3" weight="bold" color="textPrimary">
                    Cloud Sync Status
                  </Typography>
                  <Badge
                    variant={
                      isPullingSync || isPushingSync || isFetchingSync
                        ? 'info'
                        : syncStatus
                          ? 'success'
                          : 'neutral'
                    }
                    size="sm"
                  >
                    {isPullingSync || isPushingSync || isFetchingSync
                      ? 'SYNCING'
                      : String(syncStatus?.status || 'ONLINE').toUpperCase()}
                  </Badge>
                </div>
                <Typography variant="caption" color="textSecondary" truncate>
                  Delta sync across your trips, shared expenses, and settlement balances
                </Typography>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                isLoading={isPullingSync}
                disabled={isPushingSync}
                leftIcon={<AppIcon name="download" size={14} />}
                onClick={async () => {
                  try {
                    const res = await pullSync({});
                    const count =
                      (res?.trips?.length ?? 0) +
                      (res?.expenses?.length ?? 0) +
                      (res?.settlements?.length ?? 0);
                    await refetchSyncStatus();
                    showToast.success('Sync Complete', `Pulled ${count} updated records.`);
                  } catch (err) {
                    showToast.fromError(err, 'Sync pull failed');
                  }
                }}
              >
                Pull Updates
              </Button>
              <Button
                size="sm"
                variant="outline"
                isLoading={isPushingSync}
                disabled={isPullingSync}
                leftIcon={<AppIcon name="refresh-cw" size={14} />}
                onClick={async () => {
                  try {
                    await pushSync([]);
                    await refetchSyncStatus();
                    showToast.success(
                      'Queue Synced',
                      'Verified client operation queue with server.',
                    );
                  } catch (err) {
                    showToast.fromError(err, 'Sync push failed');
                  }
                }}
              >
                Sync Queue
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div
              className="border px-3.5 py-2.5"
              style={{
                borderRadius: 'var(--token-semantic-radii-control)',
                borderColor: 'var(--token-semantic-colors-border-subtle)',
                backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
              }}
            >
              <span
                className="block font-mono font-bold uppercase"
                style={{
                  fontSize: 'var(--token-semantic-typography-overline-size)',
                  letterSpacing: 'var(--token-primitive-letter-spacing-label)',
                  color: 'var(--token-semantic-colors-text-tertiary)',
                }}
              >
                CONNECTION STATE
              </span>
              <p
                className="mt-0.5 text-xs font-bold uppercase"
                style={{
                  color: syncStatus
                    ? 'var(--token-semantic-colors-feedback-success-text)'
                    : 'var(--token-semantic-colors-text-primary)',
                }}
              >
                {syncStatus ? String(syncStatus.status || 'Online') : 'Ready'}
              </p>
            </div>

            <div
              className="border px-3.5 py-2.5"
              style={{
                borderRadius: 'var(--token-semantic-radii-control)',
                borderColor: 'var(--token-semantic-colors-border-subtle)',
                backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
              }}
            >
              <span
                className="block font-mono font-bold uppercase"
                style={{
                  fontSize: 'var(--token-semantic-typography-overline-size)',
                  letterSpacing: 'var(--token-primitive-letter-spacing-label)',
                  color: 'var(--token-semantic-colors-text-tertiary)',
                }}
              >
                LAST SERVER PING
              </span>
              <p
                className="mt-0.5 truncate text-xs font-semibold tabular-nums"
                style={{ color: 'var(--token-semantic-colors-text-primary)' }}
              >
                {formattedServerPing}
              </p>
            </div>
          </div>
        </Card>

        {/* Data Rights & Account Lifecycle */}
        <Card variant="outlined" padding="md" className="space-y-4 lg:col-span-2">
          <div className="space-y-1">
            <Typography variant="h3" weight="bold" color="textPrimary">
              Data Rights &amp; Account Actions
            </Typography>
            <Typography variant="caption" color="textSecondary">
              Manage DPDP consent categories, export your personal archive, or change account status.
            </Typography>
          </div>

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {/* DPDP Privacy & Export */}
            <div
              className="flex flex-col justify-between gap-3 border p-4"
              style={{
                borderRadius: 'var(--token-semantic-radii-control)',
                borderColor: 'var(--token-semantic-colors-border-subtle)',
                backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
              }}
            >
              <div className="space-y-1">
                <Typography variant="bodySm" weight="bold" color="textPrimary">
                  DPDP Consent &amp; Data Export
                </Typography>
                <Typography variant="caption" color="textSecondary">
                  Customize optional permissions or download a portable JSON copy of your Wakeru data.
                </Typography>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => router.push('/settings/privacy')}
                  leftIcon={<AppIcon name="shield-check" size={14} />}
                >
                  Granular Consent &amp; Export
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => router.push('/privacy-policy')}
                  leftIcon={<AppIcon name="file-text" size={14} />}
                >
                  Privacy Policy
                </Button>
              </div>
            </div>

            {/* Account Lifecycle / Danger Zone */}
            <div
              className="flex flex-col justify-between gap-3 border p-4"
              style={{
                borderRadius: 'var(--token-semantic-radii-control)',
                borderColor: 'var(--token-semantic-colors-feedback-error-border)',
                backgroundColor: 'var(--token-semantic-colors-feedback-error-background)',
              }}
            >
              <div className="space-y-1">
                <Typography variant="bodySm" weight="bold" color="danger">
                  Account Lifecycle
                </Typography>
                <Typography variant="caption" color="textSecondary">
                  Temporarily hide your profile, reactivate access, or permanently delete your account.
                </Typography>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  isLoading={isReactivating}
                  disabled={isLifecycleBusy && !isReactivating}
                  onClick={() =>
                    reactivateAccount(undefined, {
                      onSuccess: () =>
                        showToast.success('Account Active', 'Your account status is active.'),
                      onError: (err) =>
                        showToast.fromError(err, 'Could not reactivate account'),
                    })
                  }
                >
                  Reactivate
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  isLoading={isDeactivating}
                  disabled={isLifecycleBusy && !isDeactivating}
                  onClick={handleDeactivate}
                >
                  Deactivate
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  isLoading={isDeleting}
                  disabled={isLifecycleBusy && !isDeleting}
                  onClick={handleDeleteAccount}
                  leftIcon={<AppIcon name="trash-2" size={14} />}
                >
                  Delete Permanently
                </Button>
              </div>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}

// 'use client';

// import React, { useState } from 'react';
// import { useRouter } from 'next/navigation';
// import { useAuth } from '@/features/auth/AuthContext';
// import { useDeleteAccount, useUpdateFcmToken } from '@/hooks/useAuth';
// import { useAppRelease } from '@/hooks/useAppRelease';
// import { useSyncPull, useSyncPush, useSyncStatus } from '@/hooks/useSync';
// import {
//   useDeactivateAccount,
//   useDeleteUserAccount,
//   useLinkedAccounts,
//   useReactivateAccount,
//   useRegisterFcmToken,
//   useUpdateUserProfile,
//   useUserPreferences,
// } from '@/hooks/useUsers';
// import { getInitials } from '@/lib/formatters';
// import { showConfirmDialog } from '@/stores/dialog.store';
// import { showToast } from '@/stores/toast.store';
// import { AppIcon } from '@/design-system/components/AppIcon';
// import { Badge } from '@/design-system/components/Badge';
// import { Button } from '@/design-system/components/Button';
// import { Card } from '@/design-system/components/Card';
// import { GlassCard } from '@/design-system/components/GlassCard';
// import { PageHeroBanner } from '@/design-system/components/PageHeroBanner';
// import { Typography } from '@/design-system/components/Typography';

// function PrivacySwitchRow({
//   label,
//   checked,
//   onChange,
// }: {
//   label: string;
//   checked: boolean;
//   onChange: (next: boolean) => void;
// }) {
//   return (
//     <div className="flex items-center justify-between gap-4 py-1">
//       <Typography variant="body" color="textPrimary">
//         {label}
//       </Typography>
//       <button
//         type="button"
//         role="switch"
//         aria-checked={checked}
//         onClick={() => onChange(!checked)}
//         className="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors"
//         style={{
//           backgroundColor: checked
//             ? 'var(--token-semantic-colors-interaction-primary-default)'
//             : 'var(--token-semantic-colors-surface-muted)',
//         }}
//         aria-label={label}
//       >
//         <span
//           className="inline-block h-4 w-4 rounded-full transition-transform"
//           style={{
//             transform: checked ? 'translateX(1.375rem)' : 'translateX(0.25rem)',
//             backgroundColor: 'var(--token-semantic-colors-surface)',
//           }}
//         />
//       </button>
//     </div>
//   );
// }

// export function PrivacyClient() {
//   const router = useRouter();
//   const { user, logout } = useAuth();
//   const { displayLabel: webReleaseLabel } = useAppRelease('web');
//   const { data: syncStatus, refetch: refetchSyncStatus } = useSyncStatus();
//   const { mutateAsync: pullSync, isPending: isPullingSync } = useSyncPull();
//   const { mutateAsync: pushSync, isPending: isPushingSync } = useSyncPush();
//   const { data: fetchedPreferences } = useUserPreferences();
//   const { data: linkedAccounts } = useLinkedAccounts();
//   const { mutate: updatePreferences } = useUpdateUserProfile();
//   const { mutate: deactivateAccount, isPending: isDeactivating } =
//     useDeactivateAccount();
//   const { mutateAsync: deleteAccount, isPending: isDeletingAuth } = useDeleteAccount();
//   const { mutateAsync: deleteUserAccount, isPending: isDeletingUser } = useDeleteUserAccount();
//   const isDeleting = isDeletingAuth || isDeletingUser;
//   const { mutate: reactivateAccount, isPending: isReactivating } =
//     useReactivateAccount();
//   const { mutateAsync: updateFcmToken, isPending: isUpdatingFcm } =
//     useUpdateFcmToken();
//   const { mutateAsync: registerUserFcmToken } = useRegisterFcmToken();

//   const prefs = (fetchedPreferences ?? user?.preferences) as
//     | {
//         discoverableByEmail?: boolean;
//         analyticsOptIn?: boolean;
//         marketingEmails?: boolean;
//         notifications?: { push?: boolean; email?: boolean };
//       }
//     | undefined;

//   const [discoverableOverride, setDiscoverableOverride] = useState<boolean | null>(
//     null,
//   );
//   const [analyticsOverride, setAnalyticsOverride] = useState<boolean | null>(
//     null,
//   );
//   const [marketingOverride, setMarketingOverride] = useState<boolean | null>(
//     null,
//   );
//   const [pushOverride, setPushOverride] = useState<boolean | null>(null);

//   const discoverableByEmail =
//     discoverableOverride ?? prefs?.discoverableByEmail ?? true;
//   const analyticsOptIn = analyticsOverride ?? prefs?.analyticsOptIn ?? true;
//   const marketingEmails = marketingOverride ?? prefs?.marketingEmails ?? false;
//   const pushEnabled = pushOverride ?? prefs?.notifications?.push ?? false;

//   const handleToggleBrowserPush = async (next: boolean) => {
//     setPushOverride(next);
//     if (
//       next &&
//       typeof window !== 'undefined' &&
//       'Notification' in window
//     ) {
//       try {
//         const perm = await Notification.requestPermission();
//         if (perm === 'granted' && 'serviceWorker' in navigator) {
//           const reg = await navigator.serviceWorker.getRegistration();
//           const sub = await reg?.pushManager?.getSubscription();
//           if (sub?.endpoint) {
//             await Promise.allSettled([
//               updateFcmToken(sub.endpoint),
//               registerUserFcmToken(sub.endpoint),
//             ]);
//           }
//         }
//       } catch {
//         // Fallback cleanly to persisting notification preference
//       }
//     }
//     persistToggle('notifications', next, { notifications: { ...(prefs?.notifications ?? {}), push: next } });
//   };

//   const persistToggle = (
//     key: 'discoverableByEmail' | 'analyticsOptIn' | 'marketingEmails' | 'notifications',
//     nextValue: boolean,
//     customPayload?: Record<string, unknown>,
//   ) => {
//     updatePreferences(
//       customPayload ?? { [key]: nextValue },
//       {
//         onSuccess: () => {
//           showToast.success('Saved', 'Privacy preference updated.');
//         },
//         onError: (err: unknown) => {
//           // Roll back optimistic override on API validation or network error
//           if (key === 'discoverableByEmail') setDiscoverableOverride(null);
//           else if (key === 'analyticsOptIn') setAnalyticsOverride(null);
//           else if (key === 'marketingEmails') setMarketingOverride(null);
//           else if (key === 'notifications') setPushOverride(null);

//           showToast.error(
//             'Update Failed',
//             err instanceof Error ? err.message : 'Unable to save privacy setting.',
//           );
//         },
//       },
//     );
//   };

//   const handleDeactivate = () => {
//     showConfirmDialog({
//       title: 'Deactivate Account?',
//       message: 'Your profile will be hidden until you reactivate by signing back in.',
//       confirmLabel: 'Deactivate',
//       destructive: true,
//       onConfirm: () => {
//         deactivateAccount('User requested temporary deactivation', {
//           onSuccess: async () => {
//             showToast.info('Account Deactivated', 'You have been signed out.');
//             await logout();
//             router.replace('/login');
//           },
//         });
//       },
//     });
//   };

//   const handleDeleteAccount = () => {
//     showConfirmDialog({
//       title: 'Delete Account Permanently?',
//       message:
//         'This action permanently deletes your account credentials and personal profile. Outstanding settlements may prevent deletion until cleared.',
//       confirmLabel: 'Delete Permanently',
//       destructive: true,
//       onConfirm: async () => {
//         try {
//           try {
//             await deleteAccount(undefined);
//           } catch (authDeleteErr) {
//             // Fall back to /users/account deletion path when /auth/me deletion cannot complete directly
//             await deleteUserAccount().catch(() => {
//               throw authDeleteErr;
//             });
//           }
//           showToast.info('Account Deleted', 'Your account has been permanently removed.');
//           await logout();
//           router.replace('/login');
//         } catch (err: unknown) {
//           showToast.error(
//             'Cannot Delete Account',
//             err instanceof Error ? err.message : 'Please resolve open balances first.',
//           );
//         }
//       },
//     });
//   };

//   return (
//     <div className="w-full space-y-5">
//       <PageHeroBanner
//         eyebrow="ACCOUNT & PRIVACY"
//         title="Privacy & Security"
//         subtitle="Manage authentication protection, discoverability, and account data controls."
//       />

//       {/* Active Session Identity Hero */}
//       <GlassCard variant="prominent" padding="lg">
//         <div className="flex flex-wrap items-center justify-between gap-4">
//           <div className="flex items-center gap-3">
//             <span
//               className="flex h-12 w-12 items-center justify-center rounded-full text-sm font-bold"
//               style={{
//                 backgroundColor: 'var(--token-semantic-colors-accent-soft)',
//                 color: 'var(--token-semantic-colors-accent)',
//               }}
//             >
//               {getInitials(user?.displayName || 'Traveler')}
//             </span>
//             <div>
//               <div className="flex items-center gap-2">
//                 <Typography variant="body" weight="bold" color="textPrimary">
//                   {user?.displayName || 'Traveler'}
//                 </Typography>
//                 <Badge variant="success" size="sm">
//                   ACTIVE SESSION
//                 </Badge>
//                 <Badge variant="neutral" size="sm">
//                   {webReleaseLabel}
//                 </Badge>
//               </div>
//               <Typography variant="caption" color="textSecondary">
//                 {user?.email || 'No email registered'}
//               </Typography>
//             </div>
//           </div>

//           <Button
//             variant="outline"
//             size="sm"
//             onClick={() => router.push('/profile/sessions')}
//           >
//             Manage Devices
//           </Button>
//         </div>
//       </GlassCard>

//       <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
//       {/* Authentication & Access */}
//       <Card variant="outlined" padding="md" className="space-y-3">
//         <Typography variant="h3" weight="bold" color="textPrimary">
//           Authentication & Access
//         </Typography>

//         <div className="divide-y" style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}>
//           <button
//             type="button"
//             onClick={() => router.push('/profile/change-password')}
//             className="flex w-full items-center justify-between py-3 text-left"
//           >
//             <div>
//               <Typography variant="body" weight="semibold" color="textPrimary">
//                 Password & Sign-In Credentials
//               </Typography>
//               <Typography variant="caption" color="textSecondary">
//                 {user?.hasPassword ? 'Change your account password' : 'Set a password for email sign-in'}
//               </Typography>
//             </div>
//             <AppIcon name="chevron-right" size={16} color="var(--token-semantic-colors-text-tertiary)" />
//           </button>

//           <button
//             type="button"
//             onClick={() => router.push('/profile/two-factor')}
//             className="flex w-full items-center justify-between py-3 text-left"
//           >
//             <div>
//               <Typography variant="body" weight="semibold" color="textPrimary">
//                 Two-Factor Authentication (2FA)
//               </Typography>
//               <Typography variant="caption" color="textSecondary">
//                 Configure authenticator TOTP & backup recovery codes
//               </Typography>
//             </div>
//             <AppIcon name="chevron-right" size={16} color="var(--token-semantic-colors-text-tertiary)" />
//           </button>

//           <button
//             type="button"
//             onClick={() => router.push('/profile/sessions')}
//             className="flex w-full items-center justify-between py-3 text-left"
//           >
//             <div>
//               <Typography variant="body" weight="semibold" color="textPrimary">
//                 Active Sessions & Trusted Devices
//               </Typography>
//               <Typography variant="caption" color="textSecondary">
//                 Inspect or revoke signed-in browsers and phones
//               </Typography>
//             </div>
//             <AppIcon name="chevron-right" size={16} color="var(--token-semantic-colors-text-tertiary)" />
//           </button>
//         </div>
//       </Card>

//       {/* Privacy Controls */}
//       <Card variant="outlined" padding="md" className="space-y-4">
//         <Typography variant="h3" weight="bold" color="textPrimary">
//           Privacy Preferences
//         </Typography>

//         <PrivacySwitchRow
//           checked={discoverableByEmail}
//           onChange={(next) => {
//             setDiscoverableOverride(next);
//             persistToggle('discoverableByEmail', next);
//           }}
//           label="Allow companions to find me by email"
//         />

//         <PrivacySwitchRow
//           checked={analyticsOptIn}
//           onChange={(next) => {
//             setAnalyticsOverride(next);
//             persistToggle('analyticsOptIn', next);
//           }}
//           label="Enable personalized spending insights"
//         />

//         <PrivacySwitchRow
//           checked={marketingEmails}
//           onChange={(next) => {
//             setMarketingOverride(next);
//             persistToggle('marketingEmails', next);
//           }}
//           label="Receive product feature updates"
//         />

//         <PrivacySwitchRow
//           checked={pushEnabled}
//           onChange={(next) => {
//             void handleToggleBrowserPush(next);
//           }}
//           label={
//             isUpdatingFcm
//               ? 'Syncing push notification settings...'
//               : 'Enable browser & push alerts'
//           }
//         />

//         {linkedAccounts ? (
//           <div
//             className="flex flex-wrap items-center gap-2 border-t pt-3 text-xs"
//             style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
//           >
//             <span style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
//               Linked Providers:
//             </span>
//             {linkedAccounts.email?.email ? (
//               <Badge variant="neutral" size="sm" label={linkedAccounts.email.email} />
//             ) : null}
//             {linkedAccounts.google?.linked ? (
//               <Badge variant="info" size="sm" label="Google" />
//             ) : null}
//             {linkedAccounts.apple?.linked ? (
//               <Badge variant="neutral" size="sm" label="Apple" />
//             ) : null}
//           </div>
//         ) : null}
//       </Card>

//       {/* Cloud Sync & Diagnostics */}
//       <Card variant="outlined" padding="md" className="space-y-3 lg:col-span-2">
//         <div className="flex flex-wrap items-center justify-between gap-2">
//           <div>
//             <Typography variant="h3" weight="bold" color="textPrimary">
//               Cloud Sync Status
//             </Typography>
//             <Typography variant="caption" color="textSecondary">
//               {syncStatus
//                 ? `Status: ${String(syncStatus.status || 'online').toUpperCase()} · Last server ping: ${new Date(syncStatus.serverTime).toLocaleString()}`
//                 : 'Check delta sync connectivity across trips, expenses, and settlements.'}
//             </Typography>
//           </div>
//           <div className="flex flex-wrap gap-2">
//             <Button
//               size="sm"
//               variant="outline"
//               isLoading={isPullingSync}
//               onClick={async () => {
//                 try {
//                   const res = await pullSync({});
//                   const count =
//                     (res?.trips?.length ?? 0) +
//                     (res?.expenses?.length ?? 0) +
//                     (res?.settlements?.length ?? 0);
//                   showToast.success('Sync Complete', `Pulled ${count} updated records.`);
//                 } catch (err) {
//                   showToast.fromError(err, 'Sync pull failed');
//                 }
//               }}
//             >
//               Pull Updates
//             </Button>
//             <Button
//               size="sm"
//               variant="outline"
//               isLoading={isPushingSync}
//               onClick={async () => {
//                 try {
//                   await pushSync([]);
//                   await refetchSyncStatus();
//                   showToast.success('Queue Synced', 'Verified client operation queue with server.');
//                 } catch (err) {
//                   showToast.fromError(err, 'Sync push failed');
//                 }
//               }}
//             >
//               Sync Queue
//             </Button>
//           </div>
//         </div>
//       </Card>

//       {/* Account Lifecycle */}
//       <Card variant="outlined" padding="md" className="space-y-4 lg:col-span-2">
//         <Typography variant="h3" weight="bold" color="textPrimary">
//           Account Actions
//         </Typography>
//         <div className="flex flex-wrap gap-3">
//           <Button
//             variant="primary"
//             onClick={() => router.push('/settings/privacy')}
//           >
//             Granular Consent &amp; Data Export
//           </Button>
//           <Button
//             variant="outline"
//             onClick={() => router.push('/privacy-policy')}
//           >
//             Read Privacy Policy
//           </Button>
//           <Button
//             variant="outline"
//             isLoading={isReactivating}
//             onClick={() =>
//               reactivateAccount(undefined, {
//                 onSuccess: () =>
//                   showToast.success('Account Active', 'Your account status is active.'),
//                 onError: (err) =>
//                   showToast.fromError(err, 'Could not reactivate account'),
//               })
//             }
//           >
//             Reactivate Account
//           </Button>
//           <Button
//             variant="outline"
//             isLoading={isDeactivating}
//             onClick={handleDeactivate}
//           >
//             Deactivate Account
//           </Button>
//           <Button
//             variant="danger"
//             isLoading={isDeleting}
//             onClick={handleDeleteAccount}
//           >
//             Delete Account Permanently
//           </Button>
//         </div>
//       </Card>
//       </div>
//     </div>
//   );
// }
