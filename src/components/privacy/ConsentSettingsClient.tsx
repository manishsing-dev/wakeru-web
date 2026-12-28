'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import React, { useMemo, useState, useSyncExternalStore } from 'react';
import { useAuth } from '@/features/auth/AuthContext';
import { useDeleteAccount } from '@/hooks/useAuth';
import {
  useDeleteUserAccount,
  useExportUserData,
  useUpdateUserConsent,
  useUserConsent,
} from '@/hooks/useUsers';
import {
  buildAcceptAllConsent,
  buildRejectNonEssentialConsent,
  CONSENT_CHANGED_EVENT,
  CONSENT_STORAGE_KEY,
  DEFAULT_OPTIONAL_CONSENT,
  OPTIONAL_CONSENT_DESCRIPTORS,
  readAnonymousConsent,
  writeAnonymousConsent,
  type ConsentToggleState,
  type OptionalConsentKey,
  type StoredAnonymousConsent,
} from '@/lib/consent';
import { showToast } from '@/stores/toast.store';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
import { PageHeroBanner } from '@/design-system/components/PageHeroBanner';
import { Typography } from '@/design-system/components/Typography';

type PendingConsentAction = 'save' | 'accept' | 'reject' | null;

function subscribeAnonymousConsent(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(CONSENT_CHANGED_EVENT, callback);
  window.addEventListener('storage', callback);
  return () => {
    window.removeEventListener(CONSENT_CHANGED_EVENT, callback);
    window.removeEventListener('storage', callback);
  };
}

let cachedRawSnapshot: string | null = null;
let cachedParsedSnapshot: StoredAnonymousConsent | null = null;

function getAnonymousConsentSnapshot(): StoredAnonymousConsent | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(CONSENT_STORAGE_KEY);
    if (raw === cachedRawSnapshot) {
      return cachedParsedSnapshot;
    }
    cachedRawSnapshot = raw;
    cachedParsedSnapshot = readAnonymousConsent();
    return cachedParsedSnapshot;
  } catch {
    return null;
  }
}

function getServerConsentSnapshot(): StoredAnonymousConsent | null {
  return null;
}

function formatUpdatedTimestamp(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString();
}

function CategorySwitch({
  id,
  label,
  checked,
  disabled = false,
  onChange,
}: {
  id: string;
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange?: (next: boolean) => void;
}) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => {
        if (!disabled && onChange) onChange(!checked);
      }}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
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
  );
}

export function ConsentSettingsClient() {
  const { user, isAuthenticated } = useAuth();
  return <ScopedConsentSettingsClient key={isAuthenticated && user?._id ? user._id : 'anonymous'} />;
}

function ScopedConsentSettingsClient() {
  const router = useRouter();
  const { user, isAuthenticated, logout, loading: authLoading } = useAuth();
  const isLoggedIn = Boolean(isAuthenticated && user);

  const {
    data: serverConsent,
    isLoading: isLoadingConsent,
    isError: isErrorConsent,
    refetch: refetchConsent,
  } = useUserConsent(isLoggedIn);
  const { mutateAsync: updateConsent, isPending: isSaving } =
    useUpdateUserConsent();
  const { mutateAsync: exportUserData, isPending: isExporting } =
    useExportUserData();
  const { mutateAsync: deleteAuthAccount, isPending: isDeletingAuth } =
    useDeleteAccount();
  const { mutateAsync: deleteUserAccount, isPending: isDeletingUser } =
    useDeleteUserAccount();
  const isDeleting = isDeletingAuth || isDeletingUser;

  const storedAnonymous = useSyncExternalStore(
    subscribeAnonymousConsent,
    getAnonymousConsentSnapshot,
    getServerConsentSnapshot,
  );

  // All optional categories default strictly to OFF (never pre-ticked).
  const [draftOverrides, setDraftOverrides] =
    useState<Partial<ConsentToggleState> | null>(null);
  const [pendingAction, setPendingAction] =
    useState<PendingConsentAction>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');

  const baseValues = useMemo<ConsentToggleState>(() => {
    if (isLoggedIn && serverConsent) {
      return {
        location: serverConsent.location === true,
        camera: serverConsent.camera === true,
        contacts: serverConsent.contacts === true,
        marketing: serverConsent.marketing === true,
        analytics: serverConsent.analytics === true,
      };
    }
    if (!isLoggedIn && storedAnonymous) {
      return {
        location: storedAnonymous.location,
        camera: storedAnonymous.camera,
        contacts: storedAnonymous.contacts,
        marketing: storedAnonymous.marketing,
        analytics: storedAnonymous.analytics,
      };
    }
    return { ...DEFAULT_OPTIONAL_CONSENT };
  }, [isLoggedIn, serverConsent, storedAnonymous]);

  const currentValues = useMemo<ConsentToggleState>(
    () => ({
      ...baseValues,
      ...(draftOverrides ?? {}),
    }),
    [baseValues, draftOverrides],
  );

  const hasRecordedDecision = isLoggedIn
    ? Boolean(serverConsent?.hasRecordedDecision)
    : Boolean(storedAnonymous?.hasRecordedDecision);

  const hasUnsavedChanges = useMemo(
    () =>
      OPTIONAL_CONSENT_DESCRIPTORS.some(
        (item) => currentValues[item.key] !== baseValues[item.key],
      ),
    [baseValues, currentValues],
  );

  const grantedCount = useMemo(
    () =>
      OPTIONAL_CONSENT_DESCRIPTORS.filter((item) => currentValues[item.key])
        .length,
    [currentValues],
  );

  const lastSavedLabel = formatUpdatedTimestamp(
    (isLoggedIn ? serverConsent?.updatedAt : storedAnonymous?.updatedAt) ??
      null,
  );

  const isBusy = authLoading || isSaving || pendingAction !== null;
  const canConfirmDelete = deleteConfirmText.trim().toUpperCase() === 'DELETE';

  const handleToggle = (key: OptionalConsentKey, next: boolean) => {
    setDraftOverrides((prev) => ({
      ...(prev ?? {}),
      [key]: next,
    }));
  };

  const persistValues = async (
    action: Exclude<PendingConsentAction, null>,
    values: ConsentToggleState,
  ) => {
    if (isBusy) return;
    setPendingAction(action);

    if (isLoggedIn) {
      try {
        await updateConsent({
          ...values,
          source: 'settings',
        });
        setDraftOverrides(null);
        showToast.success(
          'Consent Preferences Saved',
          'Your DPDP privacy choices have been stored to your Wakeru account.',
        );
      } catch (err) {
        showToast.fromError(err, 'Could not save consent preferences');
      } finally {
        setPendingAction(null);
      }
      return;
    }

    if (!writeAnonymousConsent(values, 'settings')) {
      setPendingAction(null);
      showToast.error('Preferences not saved', 'Your browser blocked storage. Please retry.');
      return;
    }
    setDraftOverrides(null);
    setPendingAction(null);
    showToast.success(
      'Preferences Saved Locally',
      'Saved for this browser. Signed-in accounts have their own privacy choices.',
    );
  };

  const handleSave = async () => {
    await persistValues('save', currentValues);
  };

  const handleAcceptAll = async () => {
    const next = buildAcceptAllConsent();
    setDraftOverrides(next);
    await persistValues('accept', next);
  };

  const handleRejectNonEssential = async () => {
    const next = buildRejectNonEssentialConsent();
    setDraftOverrides(next);
    await persistValues('reject', next);
  };

  const handleExportData = async () => {
    if (!isLoggedIn) {
      showToast.info(
        'Sign In Required',
        'Please sign in to export your personal Wakeru account archive.',
      );
      router.push('/login?next=/settings/privacy');
      return;
    }

    try {
      const archive = await exportUserData();
      if (!archive) {
        showToast.error(
          'Export Unavailable',
          'No account data archive was returned.',
        );
        return;
      }

      const jsonText = JSON.stringify(archive, null, 2);
      const blob = new Blob([jsonText], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `wakeru-personal-data-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);

      showToast.success(
        'Data Export Ready',
        'Your personal data JSON archive has been downloaded.',
      );
    } catch (err) {
      showToast.fromError(err, 'Failed to export personal data');
    }
  };

  const handleConfirmDeleteAccount = async () => {
    if (!isLoggedIn) {
      router.push('/login?next=/settings/privacy');
      return;
    }
    if (!canConfirmDelete) {
      showToast.warning(
        'Confirmation Required',
        'Please type DELETE in uppercase to permanently delete your account.',
      );
      return;
    }

    try {
      try {
        await deleteAuthAccount();
      } catch {
        await deleteUserAccount();
      }
      await logout();
      showToast.success(
        'Account Deleted',
        'Your personal profile and credentials have been removed.',
      );
      router.replace('/login');
    } catch (err) {
      showToast.fromError(err, 'Could not delete account');
    }
  };

  return (
    <div
      className="min-h-dvh px-4 py-6 sm:px-6 lg:px-8"
      style={{ backgroundColor: 'var(--token-semantic-colors-surface-background)' }}
    >
      <div className="mx-auto max-w-4xl space-y-5">
        <PageHeroBanner
          eyebrow="DPDP Privacy & Consent"
          title="Consent & Data Preferences"
          subtitle="Control exactly what optional data Wakeru may process. Every optional category starts off by default until you explicitly enable it."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/privacy-policy"
                className="inline-flex items-center gap-1.5 border px-3.5 font-semibold transition-colors hover:bg-surface-muted"
                style={{
                  minHeight: 'var(--token-semantic-sizes-touch-target-min)',
                  borderRadius: 'var(--token-semantic-radii-control)',
                  borderColor: 'var(--token-semantic-colors-border-default)',
                  backgroundColor: 'var(--token-semantic-colors-surface-raised)',
                  color: 'var(--token-semantic-colors-text-primary)',
                  fontSize: 'var(--token-semantic-typography-caption-size)',
                }}
              >
                <AppIcon name="file-text" size={14} />
                <span>Full Privacy Policy</span>
              </Link>
              <Button
                variant="outline"
                size="sm"
                onClick={() => router.push(isLoggedIn ? '/dashboard' : '/')}
                leftIcon={<AppIcon name="chevron-left" size={14} />}
              >
                {isLoggedIn ? 'Back to Dashboard' : 'Back to Home'}
              </Button>
            </div>
          }
        />

        {/* Essential (Non-toggleable) */}
        <Card variant="outlined" padding="md">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <span
                aria-hidden="true"
                className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center border"
                style={{
                  borderRadius: 'var(--token-semantic-radii-control)',
                  borderColor: 'var(--token-semantic-colors-border-subtle)',
                  backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
                  color: 'var(--token-semantic-colors-interaction-primary-default)',
                }}
              >
                <AppIcon name="shield-check" size={17} />
              </span>
              <div className="max-w-2xl space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Typography variant="h3" weight="bold" color="textPrimary">
                    Essential Account &amp; Security Data
                  </Typography>
                  <Badge variant="info" size="sm" label="Required" />
                </div>
                <Typography variant="bodySm" color="textSecondary">
                  Authentication sessions, password/2FA protection, fraud prevention, and
                  your core trip and shared expense ledger. Required for Wakeru to operate
                  and cannot be disabled.
                </Typography>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2.5 pt-1">
              <Typography variant="caption" weight="semibold" color="textSecondary">
                Always Active
              </Typography>
              <CategorySwitch
                id="consent-essential"
                label="Essential account and security data (required)"
                checked
                disabled
              />
            </div>
          </div>
        </Card>

        {/* Optional Categories */}
        <Card variant="outlined" padding="md" className="space-y-4">
          <div
            className="flex flex-wrap items-center justify-between gap-3 border-b pb-3.5"
            style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
          >
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Typography variant="h3" weight="bold" color="textPrimary">
                  Optional Processing Categories
                </Typography>
                <Badge
                  variant={grantedCount > 0 ? 'success' : 'neutral'}
                  size="sm"
                  label={`${grantedCount} of ${OPTIONAL_CONSENT_DESCRIPTORS.length} granted`}
                />
                {hasUnsavedChanges ? (
                  <Badge variant="warning" size="sm" label="Unsaved changes" />
                ) : null}
              </div>
              <Typography variant="caption" color="textSecondary">
                Toggle only the permissions you want to grant. Unchecked categories stay off.
              </Typography>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={isBusy}
                isLoading={pendingAction === 'reject'}
                onClick={() => void handleRejectNonEssential()}
              >
                Reject non-essential
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={isBusy}
                isLoading={pendingAction === 'accept'}
                onClick={() => void handleAcceptAll()}
              >
                Accept all
              </Button>
            </div>
          </div>

          {isLoggedIn && isLoadingConsent ? (
            <div className="space-y-3 py-1">
              <Skeleton height={68} />
              <Skeleton height={68} />
              <Skeleton height={68} />
            </div>
          ) : isLoggedIn && isErrorConsent && !serverConsent ? (
            <RetryErrorState
              title="Unable to Load Privacy Preferences"
              message="Could not load your saved consent settings. Retry before changing optional categories."
              onRetry={() => void refetchConsent()}
            />
          ) : (
            <div>
              {OPTIONAL_CONSENT_DESCRIPTORS.map((item, idx) => {
                const checked = currentValues[item.key];
                return (
                  <div
                    key={item.key}
                    className="flex flex-col justify-between gap-3 py-4 first:pt-1 last:pb-1 sm:flex-row sm:items-start"
                    style={
                      idx > 0
                        ? { borderTop: '1px solid var(--token-semantic-colors-border-subtle)' }
                        : undefined
                    }
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <label
                        htmlFor={`consent-${item.key}`}
                        className="block cursor-pointer font-bold"
                        style={{
                          fontSize: 'var(--token-semantic-typography-body-size)',
                          color: 'var(--token-semantic-colors-text-primary)',
                        }}
                      >
                        {item.title}
                      </label>
                      <Typography variant="bodySm" color="textSecondary">
                        {item.purpose}
                      </Typography>
                      <Typography variant="caption" color="textTertiary">
                        <strong>If off:</strong> {item.impactIfDisabled}
                      </Typography>
                    </div>

                    <div className="flex shrink-0 items-center gap-2.5 sm:pt-0.5">
                      <Badge
                        variant={checked ? 'success' : 'neutral'}
                        size="sm"
                        label={checked ? 'Granted' : 'Off'}
                      />
                      <CategorySwitch
                        id={`consent-${item.key}`}
                        label={item.title}
                        checked={checked}
                        disabled={isBusy}
                        onChange={(next) => handleToggle(item.key, next)}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div
            className="flex flex-wrap items-center justify-between gap-3 border-t pt-4"
            style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
          >
            <div
              className="text-xs"
              style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
            >
              {lastSavedLabel
                ? `Last updated: ${lastSavedLabel}`
                : 'No custom consent decision saved yet — optional toggles default to off.'}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {hasUnsavedChanges ? (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={isBusy}
                  onClick={() => setDraftOverrides(null)}
                >
                  Discard
                </Button>
              ) : null}
              <Button
                variant="primary"
                size="sm"
                disabled={isBusy || (!hasUnsavedChanges && hasRecordedDecision)}
                isLoading={pendingAction === 'save'}
                onClick={() => void handleSave()}
                leftIcon={<AppIcon name="check" size={15} />}
              >
                Save preferences
              </Button>
            </div>
          </div>
        </Card>

        {/* DPDP Data Subject Rights */}
        <Card variant="outlined" padding="md" className="space-y-4">
          <div className="space-y-1">
            <Typography variant="h3" weight="bold" color="textPrimary">
              Your DPDP Act Data Rights
            </Typography>
            <Typography variant="bodySm" color="textSecondary">
              Exercise your statutory right to access a portable copy of your personal data or
              permanently erase your account. Read full retention rules (including 6–8 year
              host financial/GST obligations) in our{' '}
              <Link
                href="/privacy-policy"
                className="font-semibold underline underline-offset-2"
                style={{ color: 'var(--token-semantic-colors-text-link)' }}
              >
                Privacy Policy
              </Link>
              .
            </Typography>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {/* Data Export Box */}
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
                  Export Personal Archive
                </Typography>
                <Typography variant="caption" color="textSecondary">
                  Download a machine-readable JSON copy of your profile, trips, expenses, and
                  recorded consent history.
                </Typography>
              </div>
              <div>
                <Button
                  size="sm"
                  variant="outline"
                  isLoading={isExporting}
                  onClick={() => void handleExportData()}
                  leftIcon={<AppIcon name="download" size={15} />}
                >
                  Request my data
                </Button>
              </div>
            </div>

            {/* Danger Zone Trigger Box */}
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
                  Permanent Account Erasure
                </Typography>
                <Typography variant="caption" color="textSecondary">
                  Revoke sessions, delete login credentials, and scrub personal identifiers
                  from Wakeru.
                </Typography>
              </div>
              <div>
                <Button
                  size="sm"
                  variant="danger"
                  disabled={isDeleting}
                  onClick={() => {
                    setShowDeleteConfirm((prev) => !prev);
                    setDeleteConfirmText('');
                  }}
                  leftIcon={<AppIcon name="trash-2" size={15} />}
                >
                  {showDeleteConfirm ? 'Hide deletion form' : 'Delete my account'}
                </Button>
              </div>
            </div>
          </div>

          {showDeleteConfirm ? (
            <div
              role="region"
              aria-label="Confirm permanent account deletion"
              className="space-y-3 border p-4"
              style={{
                borderRadius: 'var(--token-semantic-radii-card)',
                borderColor: 'var(--token-semantic-colors-feedback-error-border)',
                backgroundColor: 'var(--token-semantic-colors-feedback-error-background)',
              }}
            >
              <div className="flex items-start gap-2.5">
                <AppIcon
                  name="alert-triangle"
                  size={18}
                  color="var(--token-semantic-colors-feedback-error-text)"
                  className="mt-0.5 shrink-0"
                />
                <div className="space-y-1">
                  <Typography variant="bodySm" weight="bold" color="danger">
                    Confirm Permanent Account Deletion
                  </Typography>
                  <Typography variant="caption" color="danger">
                    This disables your account, revokes active sessions, deletes Firebase login
                    credentials, and scrubs personal PII. Shared group trip balances keep
                    anonymized ledger nodes so companions&apos; settlements stay accurate. Type{' '}
                    <span className="font-mono font-bold">DELETE</span> to proceed.
                  </Typography>
                </div>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <input
                  type="text"
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && canConfirmDelete && !isDeleting) {
                      void handleConfirmDeleteAccount();
                    }
                  }}
                  placeholder="Type DELETE to confirm"
                  aria-label="Type DELETE to confirm account deletion"
                  className="w-full border px-3 sm:max-w-xs"
                  style={{
                    minHeight: 'var(--token-semantic-sizes-touch-target-min)',
                    borderRadius: 'var(--token-semantic-radii-control)',
                    borderColor: 'var(--token-component-colors-input-border)',
                    backgroundColor: 'var(--token-component-colors-input-background)',
                    color: 'var(--token-component-colors-input-text)',
                    fontSize: 'var(--token-semantic-typography-body-size)',
                  }}
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="danger"
                    isLoading={isDeleting}
                    disabled={!canConfirmDelete || isDeleting}
                    onClick={() => void handleConfirmDeleteAccount()}
                  >
                    Confirm Permanent Deletion
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={isDeleting}
                    onClick={() => {
                      setShowDeleteConfirm(false);
                      setDeleteConfirmText('');
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            </div>
          ) : null}
        </Card>
      </div>
    </div>
  );
}// 'use client';

// import Link from 'next/link';
// import { useRouter } from 'next/navigation';
// import React, { useState, useSyncExternalStore } from 'react';
// import { useAuth } from '@/features/auth/AuthContext';
// import { useDeleteAccount } from '@/hooks/useAuth';
// import {
//   useDeleteUserAccount,
//   useExportUserData,
//   useUpdateUserConsent,
//   useUserConsent,
// } from '@/hooks/useUsers';
// import {
//   buildAcceptAllConsent,
//   buildRejectNonEssentialConsent,
//   CONSENT_CHANGED_EVENT,
//   CONSENT_STORAGE_KEY,
//   DEFAULT_OPTIONAL_CONSENT,
//   OPTIONAL_CONSENT_DESCRIPTORS,
//   readAnonymousConsent,
//   writeAnonymousConsent,
//   type ConsentToggleState,
//   type OptionalConsentKey,
//   type StoredAnonymousConsent,
// } from '@/lib/consent';
// import { showToast } from '@/stores/toast.store';
// import { AppIcon } from '@/design-system/components/AppIcon';
// import { Badge } from '@/design-system/components/Badge';
// import { Button } from '@/design-system/components/Button';
// import { Card } from '@/design-system/components/Card';
// import { PageHeroBanner } from '@/design-system/components/PageHeroBanner';
// import { Typography } from '@/design-system/components/Typography';

// function subscribeAnonymousConsent(callback: () => void): () => void {
//   if (typeof window === 'undefined') return () => {};
//   window.addEventListener(CONSENT_CHANGED_EVENT, callback);
//   window.addEventListener('storage', callback);
//   return () => {
//     window.removeEventListener(CONSENT_CHANGED_EVENT, callback);
//     window.removeEventListener('storage', callback);
//   };
// }

// let cachedRawSnapshot: string | null = null;
// let cachedParsedSnapshot: StoredAnonymousConsent | null = null;

// function getAnonymousConsentSnapshot(): StoredAnonymousConsent | null {
//   if (typeof window === 'undefined') return null;
//   try {
//     const raw = window.localStorage.getItem(CONSENT_STORAGE_KEY);
//     if (raw === cachedRawSnapshot) {
//       return cachedParsedSnapshot;
//     }
//     cachedRawSnapshot = raw;
//     cachedParsedSnapshot = readAnonymousConsent();
//     return cachedParsedSnapshot;
//   } catch {
//     return null;
//   }
// }

// function getServerConsentSnapshot(): StoredAnonymousConsent | null {
//   return null;
// }

// function CategorySwitch({
//   id,
//   label,
//   checked,
//   disabled = false,
//   onChange,
// }: {
//   id: string;
//   label: string;
//   checked: boolean;
//   disabled?: boolean;
//   onChange?: (next: boolean) => void;
// }) {
//   return (
//     <button
//       id={id}
//       type="button"
//       role="switch"
//       aria-checked={checked}
//       aria-label={label}
//       disabled={disabled}
//       onClick={() => {
//         if (!disabled && onChange) onChange(!checked);
//       }}
//       className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
//         disabled ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'
//       }`}
//       style={{
//         backgroundColor: checked
//           ? 'var(--token-semantic-colors-interaction-primary-default)'
//           : 'var(--token-semantic-colors-surface-muted)',
//       }}
//     >
//       <span
//         className="inline-block h-4 w-4 rounded-full transition-transform"
//         style={{
//           transform: checked ? 'translateX(1.375rem)' : 'translateX(0.25rem)',
//           backgroundColor: 'var(--token-semantic-colors-surface)',
//         }}
//       />
//     </button>
//   );
// }

// export function ConsentSettingsClient() {
//   const router = useRouter();
//   const { user, isAuthenticated, logout } = useAuth();
//   const isLoggedIn = Boolean(isAuthenticated && user);

//   const {
//     data: serverConsent,
//     isLoading: isLoadingConsent,
//   } = useUserConsent(isLoggedIn);
//   const { mutateAsync: updateConsent, isPending: isSaving } =
//     useUpdateUserConsent();
//   const { mutateAsync: exportUserData, isPending: isExporting } =
//     useExportUserData();
//   const { mutateAsync: deleteAuthAccount, isPending: isDeletingAuth } =
//     useDeleteAccount();
//   const { mutateAsync: deleteUserAccount, isPending: isDeletingUser } =
//     useDeleteUserAccount();
//   const isDeleting = isDeletingAuth || isDeletingUser;

//   const storedAnonymous = useSyncExternalStore(
//     subscribeAnonymousConsent,
//     getAnonymousConsentSnapshot,
//     getServerConsentSnapshot,
//   );

//   // All optional categories default strictly to OFF (never pre-ticked).
//   const [draftOverrides, setDraftOverrides] =
//     useState<Partial<ConsentToggleState> | null>(null);
//   const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
//   const [deleteConfirmText, setDeleteConfirmText] = useState('');

//   const baseValues: ConsentToggleState =
//     isLoggedIn && serverConsent
//       ? {
//           location: serverConsent.location === true,
//           camera: serverConsent.camera === true,
//           contacts: serverConsent.contacts === true,
//           marketing: serverConsent.marketing === true,
//           analytics: serverConsent.analytics === true,
//         }
//       : !isLoggedIn && storedAnonymous
//         ? {
//             location: storedAnonymous.location,
//             camera: storedAnonymous.camera,
//             contacts: storedAnonymous.contacts,
//             marketing: storedAnonymous.marketing,
//             analytics: storedAnonymous.analytics,
//           }
//         : { ...DEFAULT_OPTIONAL_CONSENT };

//   const currentValues: ConsentToggleState = {
//     ...baseValues,
//     ...(draftOverrides ?? {}),
//   };

//   const lastSavedAt =
//     (isLoggedIn ? serverConsent?.updatedAt : storedAnonymous?.updatedAt) ?? null;

//   const handleToggle = (key: OptionalConsentKey, next: boolean) => {
//     setDraftOverrides((prev) => ({
//       ...(prev ?? {}),
//       [key]: next,
//     }));
//   };

//   const persistValues = async (values: ConsentToggleState) => {
//     writeAnonymousConsent(values, 'settings');
//     if (isLoggedIn) {
//       try {
//         await updateConsent({
//           ...values,
//           source: 'settings',
//         });
//         setDraftOverrides(null);
//         showToast.success(
//           'Consent Preferences Saved',
//           'Your DPDP privacy choices have been stored to your Wakeru account.',
//         );
//       } catch (err) {
//         showToast.fromError(err, 'Could not save consent preferences');
//       }
//       return;
//     }

//     setDraftOverrides(null);
//     showToast.success(
//       'Preferences Saved Locally',
//       'Stored in this browser. Sign in anytime to sync choices across your Wakeru account.',
//     );
//   };

//   const handleSave = async () => {
//     await persistValues(currentValues);
//   };

//   const handleAcceptAll = async () => {
//     const next = buildAcceptAllConsent();
//     setDraftOverrides(next);
//     await persistValues(next);
//   };

//   const handleRejectNonEssential = async () => {
//     const next = buildRejectNonEssentialConsent();
//     setDraftOverrides(next);
//     await persistValues(next);
//   };

//   const handleExportData = async () => {
//     if (!isLoggedIn) {
//       showToast.info(
//         'Sign In Required',
//         'Please sign in to export your personal Wakeru account archive.',
//       );
//       router.push('/login?next=/settings/privacy');
//       return;
//     }

//     try {
//       const archive = await exportUserData();
//       if (!archive) {
//         showToast.error('Export Unavailable', 'No account data archive was returned.');
//         return;
//       }

//       const jsonText = JSON.stringify(archive, null, 2);
//       const blob = new Blob([jsonText], { type: 'application/json' });
//       const url = URL.createObjectURL(blob);
//       const link = document.createElement('a');
//       link.href = url;
//       link.download = `wakeru-personal-data-${new Date().toISOString().slice(0, 10)}.json`;
//       document.body.appendChild(link);
//       link.click();
//       link.remove();
//       URL.revokeObjectURL(url);

//       showToast.success(
//         'Data Export Ready',
//         'Your personal data JSON archive has been downloaded.',
//       );
//     } catch (err) {
//       showToast.fromError(err, 'Failed to export personal data');
//     }
//   };

//   const handleConfirmDeleteAccount = async () => {
//     if (!isLoggedIn) {
//       router.push('/login?next=/settings/privacy');
//       return;
//     }
//     if (deleteConfirmText.trim().toUpperCase() !== 'DELETE') {
//       showToast.warning(
//         'Confirmation Required',
//         'Please type DELETE in uppercase to permanently delete your account.',
//       );
//       return;
//     }

//     try {
//       try {
//         await deleteAuthAccount();
//       } catch {
//         await deleteUserAccount();
//       }
//       await logout();
//       showToast.success(
//         'Account Deleted',
//         'Your personal profile and credentials have been removed.',
//       );
//       router.replace('/login');
//     } catch (err) {
//       showToast.fromError(err, 'Could not delete account');
//     }
//   };

//   return (
//     <div
//       className="min-h-dvh px-4 py-6 sm:px-6 lg:px-8"
//       style={{ backgroundColor: 'var(--token-semantic-colors-background)' }}
//     >
//       <div className="mx-auto max-w-4xl space-y-5">
//         <PageHeroBanner
//           eyebrow="DPDP Privacy & Consent"
//           title="Consent & Data Preferences"
//           subtitle="Control exactly what optional data Wakeru may process. Every optional category starts off by default until you explicitly enable it."
//           actions={
//             <div className="flex flex-wrap items-center gap-2">
//               <Link
//                 href="/privacy-policy"
//                 className="inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold transition-colors"
//                 style={{
//                   borderColor: 'var(--token-semantic-colors-border-default)',
//                   backgroundColor: 'var(--token-semantic-colors-surface)',
//                   color: 'var(--token-semantic-colors-text-primary)',
//                 }}
//               >
//                 <AppIcon name="file-text" size={14} />
//                 <span>Full Privacy Policy</span>
//               </Link>
//               <Button
//                 variant="outline"
//                 size="sm"
//                 onClick={() => router.push(isLoggedIn ? '/dashboard' : '/')}
//               >
//                 {isLoggedIn ? 'Back to Dashboard' : 'Back to Home'}
//               </Button>
//             </div>
//           }
//         />

//         {/* Essential (Non-toggleable) */}
//         <Card variant="outlined" padding="md" className="space-y-3">
//           <div className="flex flex-wrap items-start justify-between gap-4">
//             <div className="max-w-2xl space-y-1">
//               <div className="flex flex-wrap items-center gap-2">
//                 <Typography variant="h3" weight="bold" color="textPrimary">
//                   Essential Account &amp; Security Data
//                 </Typography>
//                 <Badge variant="info" size="sm" label="Required" />
//               </div>
//               <Typography variant="bodySm" color="textSecondary">
//                 Authentication sessions, password/2FA protection, fraud prevention, and
//                 your core trip and shared expense ledger. Required for Wakeru to operate
//                 and cannot be disabled.
//               </Typography>
//             </div>
//             <div className="flex items-center gap-2 pt-1">
//               <Typography variant="caption" weight="semibold" color="textSecondary">
//                 Always Active
//               </Typography>
//               <CategorySwitch
//                 id="consent-essential"
//                 label="Essential account and security data (required)"
//                 checked
//                 disabled
//               />
//             </div>
//           </div>
//         </Card>

//         {/* Optional Categories */}
//         <Card variant="outlined" padding="md" className="space-y-4">
//           <div
//             className="flex flex-wrap items-center justify-between gap-3 border-b pb-3"
//             style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
//           >
//             <div>
//               <Typography variant="h3" weight="bold" color="textPrimary">
//                 Optional Processing Categories
//               </Typography>
//               <Typography variant="caption" color="textSecondary">
//                 Toggle only the permissions you want to grant. Unchecked categories stay off.
//               </Typography>
//             </div>
//             <div className="flex flex-wrap gap-2">
//               <Button
//                 size="sm"
//                 variant="outline"
//                 disabled={isSaving}
//                 onClick={() => void handleRejectNonEssential()}
//               >
//                 Reject non-essential
//               </Button>
//               <Button
//                 size="sm"
//                 variant="outline"
//                 disabled={isSaving}
//                 onClick={() => void handleAcceptAll()}
//               >
//                 Accept all
//               </Button>
//             </div>
//           </div>

//           {isLoggedIn && isLoadingConsent ? (
//             <Typography variant="bodySm" color="textSecondary">
//               Loading your stored consent preferences...
//             </Typography>
//           ) : (
//             <div className="divide-y" style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}>
//               {OPTIONAL_CONSENT_DESCRIPTORS.map((item) => {
//                 const checked = currentValues[item.key];
//                 return (
//                   <div
//                     key={item.key}
//                     className="flex flex-col justify-between gap-4 py-4 first:pt-1 last:pb-1 sm:flex-row sm:items-start"
//                   >
//                     <div className="space-y-1.5">
//                       <label
//                         htmlFor={`consent-${item.key}`}
//                         className="block cursor-pointer text-base font-bold"
//                         style={{ color: 'var(--token-semantic-colors-text-primary)' }}
//                       >
//                         {item.title}
//                       </label>
//                       <Typography variant="bodySm" color="textSecondary">
//                         {item.purpose}
//                       </Typography>
//                       <Typography variant="caption" color="textTertiary">
//                         <strong>If off:</strong> {item.impactIfDisabled}
//                       </Typography>
//                     </div>
//                     <div className="flex shrink-0 items-center gap-2 sm:pt-1">
//                       <Typography variant="caption" color="textSecondary">
//                         {checked ? 'Granted' : 'Off'}
//                       </Typography>
//                       <CategorySwitch
//                         id={`consent-${item.key}`}
//                         label={item.title}
//                         checked={checked}
//                         onChange={(next) => handleToggle(item.key, next)}
//                       />
//                     </div>
//                   </div>
//                 );
//               })}
//             </div>
//           )}

//           <div
//             className="flex flex-wrap items-center justify-between gap-3 border-t pt-4"
//             style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
//           >
//             <div className="text-xs" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
//               {lastSavedAt
//                 ? `Last updated: ${new Date(lastSavedAt).toLocaleString()}`
//                 : 'No custom consent decision saved yet — optional toggles default to off.'}
//             </div>
//             <Button
//               variant="primary"
//               isLoading={isSaving}
//               onClick={() => void handleSave()}
//               leftIcon={<AppIcon name="check" size={16} />}
//             >
//               Save preferences
//             </Button>
//           </div>
//         </Card>

//         {/* DPDP Data Subject Rights */}
//         <Card variant="outlined" padding="md" className="space-y-4">
//           <div className="space-y-1">
//             <Typography variant="h3" weight="bold" color="textPrimary">
//               Your DPDP Act Data Rights
//             </Typography>
//             <Typography variant="bodySm" color="textSecondary">
//               Exercise your statutory right to access a portable copy of your personal data or
//               permanently erase your account. Read full retention rules (including 6–8 year
//               host financial/GST obligations) in our{' '}
//               <Link href="/privacy-policy" className="font-semibold underline">
//                 Privacy Policy
//               </Link>
//               .
//             </Typography>
//           </div>

//           <div className="flex flex-wrap gap-3">
//             <Button
//               variant="outline"
//               isLoading={isExporting}
//               onClick={() => void handleExportData()}
//               leftIcon={<AppIcon name="download" size={16} />}
//             >
//               Request my data
//             </Button>
//             <Button
//               variant="danger"
//               disabled={isDeleting}
//               onClick={() => setShowDeleteConfirm((prev) => !prev)}
//               leftIcon={<AppIcon name="trash-2" size={16} />}
//             >
//               Delete my account
//             </Button>
//           </div>

//           {showDeleteConfirm ? (
//             <div
//               className="space-y-3 rounded-2xl border p-4"
//               style={{
//                 borderColor: 'var(--token-semantic-colors-feedback-error-border)',
//                 backgroundColor: 'var(--token-semantic-colors-feedback-error-background)',
//               }}
//             >
//               <Typography variant="bodySm" weight="bold" color="danger">
//                 Confirm Permanent Account Deletion
//               </Typography>
//               <Typography variant="caption" color="danger">
//                 This disables your account, revokes active sessions, deletes Firebase login
//                 credentials, and scrubs personal PII. Shared group trip balances keep
//                 anonymized ledger nodes so companions&apos; settlements stay accurate. Type{' '}
//                 <span className="font-mono font-bold">DELETE</span> to proceed.
//               </Typography>
//               <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
//                 <input
//                   type="text"
//                   value={deleteConfirmText}
//                   onChange={(e) => setDeleteConfirmText(e.target.value)}
//                   placeholder="Type DELETE to confirm"
//                   aria-label="Type DELETE to confirm account deletion"
//                   className="rounded-xl border px-3 py-2 text-sm"
//                   style={{
//                     borderColor: 'var(--token-semantic-colors-border-default)',
//                     backgroundColor: 'var(--token-semantic-colors-surface)',
//                     color: 'var(--token-semantic-colors-text-primary)',
//                   }}
//                 />
//                 <div className="flex gap-2">
//                   <Button
//                     size="sm"
//                     variant="danger"
//                     isLoading={isDeleting}
//                     disabled={deleteConfirmText.trim().toUpperCase() !== 'DELETE'}
//                     onClick={() => void handleConfirmDeleteAccount()}
//                   >
//                     Confirm Permanent Deletion
//                   </Button>
//                   <Button
//                     size="sm"
//                     variant="outline"
//                     onClick={() => {
//                       setShowDeleteConfirm(false);
//                       setDeleteConfirmText('');
//                     }}
//                   >
//                     Cancel
//                   </Button>
//                 </div>
//               </div>
//             </div>
//           ) : null}
//         </Card>
//       </div>
//     </div>
//   );
// }
