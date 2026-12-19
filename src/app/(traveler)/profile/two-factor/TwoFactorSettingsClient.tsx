'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { authApi } from '@/api/auth';
import { TwoFactorCodeInput } from '@/components/security/TwoFactorCodeInput';
import { useAuth } from '@/features/auth/AuthContext';
import { queryKeys } from '@/hooks/queryKeys';
import { normalizeApiError } from '@/lib/error';
import { copyToClipboard, shareContent } from '@/lib/share';
import { showToast } from '@/stores/toast.store';
import type { TwoFactorSetupResult } from '@/types/auth.types';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { GlobalBackground } from '@/design-system/components/GlobalBackground';
import { Input } from '@/design-system/components/Input';
import { Typography } from '@/design-system/components/Typography';

type ScreenMode =
  | 'overview'
  | 'setup'
  | 'backup_codes'
  | 'regenerate'
  | 'disable';

function formatManualKey(key: string): string {
  return key.replace(/(.{4})/g, '$1 ').trim();
}

function formatEnabledDate(dateValue?: string | null): string {
  if (!dateValue) return 'Active';
  const parsed = new Date(dateValue);
  if (Number.isNaN(parsed.getTime())) return 'Active';
  return parsed.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function TwoFactorSettingsClient() {
  const router = useRouter();
  const { user, setUser, reauthenticateForSensitiveAction } = useAuth();

  const [mode, setMode] = useState<ScreenMode>('overview');
  const [setupData, setSetupData] = useState<TwoFactorSetupResult | null>(null);
  const [setupCode, setSetupCode] = useState('');
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [actionPassword, setActionPassword] = useState('');
  const [actionCode, setActionCode] = useState('');
  const [disableUsingBackup, setDisableUsingBackup] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const statusQuery = useQuery({
    queryKey: queryKeys.auth.twoFactorStatus,
    queryFn: async () => {
      const res = await authApi.get2FAStatus();
      return res.data;
    },
    staleTime: 30_000,
  });

  const isEnabled =
    statusQuery.data?.enabled ?? Boolean(user?.twoFactorEnabled);
  const enabledAt =
    statusQuery.data?.enabledAt ?? user?.twoFactorEnabledAt ?? null;
  const backupCodesRemaining =
    statusQuery.data?.backupCodesRemaining ??
    user?.twoFactorBackupCodesRemaining ??
    0;

  const handleBack = () => {
    if (mode !== 'overview') {
      setMode('overview');
      setErrorText(null);
      setActionPassword('');
      setActionCode('');
      setSetupCode('');
      return;
    }
    router.back();
  };

  const handleStartSetup = async () => {
    setIsBusy(true);
    setErrorText(null);
    try {
      const res = await authApi.setup2FA();
      if (!res.success || !res.data) {
        throw new Error(res.message || 'Could not start 2FA setup.');
      }
      setSetupData(res.data);
      setSetupCode('');
      setMode('setup');
    } catch (err: unknown) {
      const normalized = normalizeApiError(err);
      setErrorText(normalized.message);
      showToast.error('Setup Failed', normalized.message);
    } finally {
      setIsBusy(false);
    }
  };

  const handleConfirmSetup = async (codeOverride?: string) => {
    if (isBusy) return;
    const candidate = (codeOverride ?? setupCode).replace(/\D/g, '');
    if (candidate.length !== 6) {
      setErrorText('Enter the 6-digit code shown in your authenticator app.');
      return;
    }

    setIsBusy(true);
    setErrorText(null);
    try {
      const res = await authApi.confirm2FA({ code: candidate });
      if (!res.success || !res.data) {
        throw new Error(res.message || 'Verification failed.');
      }
      if (res.data.user) {
        setUser(res.data.user);
      }
      setBackupCodes(res.data.backupCodes || []);
      setSetupData(null);
      setSetupCode('');
      await statusQuery.refetch();
      showToast.success(
        'Two-Factor Enabled',
        'Save your recovery codes below in a secure place.',
      );
      setMode('backup_codes');
    } catch (err: unknown) {
      const normalized = normalizeApiError(err);
      setErrorText(normalized.message);
    } finally {
      setIsBusy(false);
    }
  };

  const handleCopyManualKey = async () => {
    if (!setupData?.manualKey) return;
    const copied = await copyToClipboard(setupData.manualKey);
    if (copied) {
      showToast.success('Copied', 'Manual setup key copied to clipboard.');
    }
  };

  const handleCopyBackupCodes = async () => {
    if (!backupCodes.length) return;
    const copied = await copyToClipboard(backupCodes.join('\n'));
    if (copied) {
      showToast.success('Recovery Codes Copied', 'Store them in a safe place.');
    }
  };

  const handleShareBackupCodes = async () => {
    if (!backupCodes.length) return;
    const result = await shareContent({
      title: 'Wakeru Two-Factor Recovery Codes',
      text: [
        'Wakeru Two-Factor Authentication Recovery Codes',
        `Account: ${user?.email || ''}`,
        'Each code can only be used once:',
        '',
        ...backupCodes,
      ].join('\n'),
    });
    if (result.copied) {
      showToast.success('Recovery Codes Copied', 'Store them in a safe place.');
    }
  };

  const handleSensitiveAction = async (target: 'regenerate' | 'disable') => {
    if (isBusy) return;
    const cleanCode = actionCode.trim();
    const needsPassword = Boolean(user?.hasPassword);

    if (needsPassword && !actionPassword.trim()) {
      setErrorText('Enter your account password to confirm your identity.');
      return;
    }

    if (target === 'regenerate' || !disableUsingBackup) {
      if (cleanCode.replace(/\D/g, '').length !== 6) {
        setErrorText(
          'Enter the current 6-digit code from your authenticator app.',
        );
        return;
      }
    } else if (cleanCode.replace(/[\s-]/g, '').length < 6) {
      setErrorText('Enter one of your 8-character recovery codes.');
      return;
    }

    setIsBusy(true);
    setErrorText(null);
    try {
      const idToken = await reauthenticateForSensitiveAction(
        needsPassword ? actionPassword : undefined,
      );

      if (target === 'regenerate') {
        const res = await authApi.regenerate2FABackupCodes({
          idToken,
          code: cleanCode.replace(/\D/g, ''),
        });
        if (!res.success || !res.data) {
          throw new Error(
            res.message || 'Could not regenerate recovery codes.',
          );
        }
        if (res.data.user) {
          setUser(res.data.user);
        }
        setBackupCodes(res.data.backupCodes || []);
        setActionPassword('');
        setActionCode('');
        await statusQuery.refetch();
        showToast.success(
          'Recovery Codes Updated',
          'Previous recovery codes are now invalid.',
        );
        setMode('backup_codes');
        return;
      }

      const res = await authApi.disable2FA({
        idToken,
        code: cleanCode,
        isBackupCode: disableUsingBackup,
      });
      if (!res.success || !res.data) {
        throw new Error(
          res.message || 'Could not disable two-factor authentication.',
        );
      }

      if (res.data.user) {
        setUser(res.data.user);
      }
      setBackupCodes([]);
      setActionPassword('');
      setActionCode('');
      await statusQuery.refetch();
      showToast.success(
        'Two-Factor Disabled',
        'Authenticator app verification has been turned off.',
      );
      setMode('overview');
    } catch (err: unknown) {
      const normalized = normalizeApiError(err);
      setErrorText(normalized.message);
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <GlobalBackground>
      <div className="min-h-screen w-full flex flex-col">
        <header
          className="flex items-center justify-between px-4 sm:px-6 py-3.5 border-b"
          style={{
            backgroundColor: 'var(--token-semantic-colors-surface-default)',
            borderColor: 'var(--token-semantic-colors-border-default)',
          }}
        >
          <button
            type="button"
            onClick={handleBack}
            aria-label="Go back"
            className="p-2 rounded-lg cursor-pointer"
            style={{ color: 'var(--token-semantic-colors-text-primary)' }}
          >
            <AppIcon name="arrow-left" size={20} />
          </button>
          <Typography variant="subtitle" weight="bold" color="textPrimary">
            Two-Factor Authentication
          </Typography>
          <div className="w-9" />
        </header>

        <main className="w-full max-w-xl mx-auto p-4 sm:p-6 space-y-5">
          {errorText ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border p-3.5"
              style={{
                backgroundColor: 'var(--token-semantic-colors-feedback-error-background)',
                borderColor: 'var(--token-semantic-colors-feedback-error-border)',
                color: 'var(--token-semantic-colors-feedback-error-text)',
              }}
            >
              <AppIcon name="circle-alert" size={18} className="shrink-0 mt-0.5" />
              <Typography variant="caption" color="danger">
                {errorText}
              </Typography>
            </div>
          ) : null}

          {mode === 'overview' ? (
            <Card variant="outlined" padding="lg" className="space-y-5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className="inline-flex items-center justify-center rounded-xl p-2.5"
                    style={{
                      backgroundColor: isEnabled
                        ? 'var(--token-semantic-colors-feedback-success-background)'
                        : 'var(--token-semantic-colors-surface-sunken)',
                      color: isEnabled
                        ? 'var(--token-semantic-colors-feedback-success)'
                        : 'var(--token-semantic-colors-text-secondary)',
                    }}
                  >
                    <AppIcon name="smartphone" size={22} />
                  </div>
                  <div>
                    <Typography variant="subtitle" weight="bold" color="textPrimary">
                      Authenticator App
                    </Typography>
                    <Typography variant="caption" color="textSecondary">
                      {isEnabled
                        ? `Enabled ${formatEnabledDate(enabledAt)}`
                        : 'Not configured'}
                    </Typography>
                  </div>
                </div>

                <Badge
                  variant={isEnabled ? 'success' : 'neutral'}
                  label={isEnabled ? 'On' : 'Off'}
                />
              </div>

              <Typography variant="bodySm" color="textSecondary">
                {isEnabled
                  ? 'A 6-digit verification code from your authenticator app is required each time you sign in with your password or Google account.'
                  : 'Protect your Wakeru account by requiring a 6-digit code from an authenticator app like Google Authenticator, Authy, or 1Password when signing in.'}
              </Typography>

              {isEnabled ? (
                <div
                  className="flex items-center justify-between rounded-xl border px-4 py-3"
                  style={{
                    backgroundColor: 'var(--token-semantic-colors-surface-elevated)',
                    borderColor: 'var(--token-semantic-colors-border-default)',
                  }}
                >
                  <Typography variant="bodySm" color="textSecondary">
                    Recovery codes remaining
                  </Typography>
                  <Typography
                    variant="bodySm"
                    weight="bold"
                    color={backupCodesRemaining <= 2 ? 'warning' : 'textPrimary'}
                  >
                    {statusQuery.isLoading ? '...' : `${backupCodesRemaining} of 10`}
                  </Typography>
                </div>
              ) : null}

              {!isEnabled ? (
                <Button
                  variant="primary"
                  size="lg"
                  fullWidth
                  loading={isBusy}
                  disabled={isBusy}
                  onClick={() => void handleStartSetup()}
                >
                  Enable Authenticator App
                </Button>
              ) : (
                <div className="space-y-3">
                  <Button
                    variant="secondary"
                    size="md"
                    fullWidth
                    onClick={() => {
                      setErrorText(null);
                      setActionPassword('');
                      setActionCode('');
                      setMode('regenerate');
                    }}
                  >
                    Regenerate Recovery Codes
                  </Button>
                  <Button
                    variant="destructive"
                    size="md"
                    fullWidth
                    onClick={() => {
                      setErrorText(null);
                      setActionPassword('');
                      setActionCode('');
                      setDisableUsingBackup(false);
                      setMode('disable');
                    }}
                  >
                    Disable Two-Factor Auth
                  </Button>
                </div>
              )}
            </Card>
          ) : null}

          {mode === 'setup' && setupData ? (
            <Card variant="outlined" padding="lg" className="space-y-5">
              <div className="space-y-1.5">
                <Typography variant="title" weight="bold" color="textPrimary">
                  Scan QR Code
                </Typography>
                <Typography variant="caption" color="textSecondary">
                  Scan this code in Google Authenticator, Authy, 1Password, or another TOTP app, or copy the setup key below.
                </Typography>
              </div>

              <div className="flex flex-col items-center gap-3">
                {setupData.qrCodeDataUrl ? (
                  <div
                    className="rounded-2xl border p-4 inline-flex items-center justify-center"
                    style={{
                      backgroundColor: 'var(--token-primitive-colors-neutral-0)',
                      borderColor: 'var(--token-semantic-colors-border-default)',
                    }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={setupData.qrCodeDataUrl}
                      alt="Authenticator app QR code"
                      width={188}
                      height={188}
                      className="block"
                    />
                  </div>
                ) : null}

                {setupData.otpauthUri ? (
                  <a
                    href={setupData.otpauthUri}
                    className="text-xs font-semibold underline"
                    style={{ color: 'var(--token-semantic-colors-text-link)' }}
                  >
                    Open directly in authenticator app
                  </a>
                ) : null}
              </div>

              <div
                className="flex items-center justify-between gap-3 rounded-xl border p-3.5"
                style={{
                  backgroundColor: 'var(--token-semantic-colors-surface-elevated)',
                  borderColor: 'var(--token-semantic-colors-border-default)',
                }}
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <Typography variant="caption" color="textTertiary">
                    Manual setup key ({setupData.issuer})
                  </Typography>
                  <p
                    className="font-mono text-sm font-semibold break-all"
                    style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                  >
                    {formatManualKey(setupData.manualKey)}
                  </p>
                </div>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handleCopyManualKey()}
                  leftIcon={<AppIcon name="copy" size={14} />}
                >
                  Copy
                </Button>
              </div>

              <div className="space-y-3">
                <Typography variant="caption" weight="semibold" color="textSecondary">
                  Enter the 6-digit code from your app to confirm setup
                </Typography>

                <TwoFactorCodeInput
                  value={setupCode}
                  onChange={(next) => {
                    setSetupCode(next);
                    if (errorText) setErrorText(null);
                  }}
                  onComplete={(completed) => void handleConfirmSetup(completed)}
                  disabled={isBusy}
                />
              </div>

              <Button
                variant="primary"
                size="lg"
                fullWidth
                loading={isBusy}
                disabled={isBusy || setupCode.replace(/\D/g, '').length !== 6}
                onClick={() => void handleConfirmSetup()}
              >
                Verify &amp; Enable 2FA
              </Button>
            </Card>
          ) : null}

          {mode === 'backup_codes' ? (
            <Card variant="outlined" padding="lg" className="space-y-5">
              <div className="flex items-center gap-2.5">
                <AppIcon
                  name="triangle-alert"
                  size={20}
                  color="var(--token-semantic-colors-feedback-warning)"
                />
                <Typography variant="subtitle" weight="bold" color="textPrimary">
                  Save Your Recovery Codes
                </Typography>
              </div>

              <Typography variant="caption" color="textSecondary">
                These 10 recovery codes are shown only once. Use a code to sign in if you ever lose access to your authenticator app.
              </Typography>

              <div className="grid grid-cols-2 gap-2.5">
                {backupCodes.map((entry) => (
                  <div
                    key={entry}
                    className="rounded-xl border px-3 py-2 text-center font-mono text-sm font-semibold"
                    style={{
                      backgroundColor: 'var(--token-semantic-colors-surface-elevated)',
                      borderColor: 'var(--token-semantic-colors-border-default)',
                      color: 'var(--token-semantic-colors-text-primary)',
                    }}
                  >
                    {entry}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <Button
                  variant="outline"
                  size="md"
                  onClick={() => void handleCopyBackupCodes()}
                  leftIcon={<AppIcon name="copy" size={16} />}
                >
                  Copy All
                </Button>
                <Button
                  variant="secondary"
                  size="md"
                  onClick={() => void handleShareBackupCodes()}
                  leftIcon={<AppIcon name="share-2" size={16} />}
                >
                  Save / Share
                </Button>
              </div>

              <Button
                variant="primary"
                size="lg"
                fullWidth
                onClick={() => {
                  setBackupCodes([]);
                  setMode('overview');
                }}
              >
                I&apos;ve Saved My Recovery Codes
              </Button>
            </Card>
          ) : null}

          {mode === 'regenerate' || mode === 'disable' ? (
            <Card variant="outlined" padding="lg" className="space-y-5">
              <div className="space-y-1.5">
                <Typography variant="title" weight="bold" color="textPrimary">
                  {mode === 'disable'
                    ? 'Disable Two-Factor Authentication'
                    : 'Regenerate Recovery Codes'}
                </Typography>
                <Typography variant="caption" color="textSecondary">
                  {mode === 'disable'
                    ? 'Re-verify your identity and enter an authenticator or backup code to disable 2FA.'
                    : 'Re-verify your identity and enter your current 6-digit authenticator code. Old recovery codes will stop working.'}
                </Typography>
              </div>

              {user?.hasPassword ? (
                <Input
                  label="Current Password"
                  type="password"
                  placeholder="Enter your password"
                  value={actionPassword}
                  onChangeText={(text) => {
                    setActionPassword(text);
                    if (errorText) setErrorText(null);
                  }}
                />
              ) : (
                <div
                  className="rounded-xl border p-3"
                  style={{
                    backgroundColor: 'var(--token-semantic-colors-surface-elevated)',
                    borderColor: 'var(--token-semantic-colors-border-default)',
                  }}
                >
                  <Typography variant="caption" color="textSecondary">
                    Continuing will prompt you to confirm your Google account.
                  </Typography>
                </div>
              )}

              <div className="space-y-2">
                <Typography variant="caption" weight="semibold" color="textSecondary">
                  {mode === 'disable' && disableUsingBackup
                    ? 'Recovery Code'
                    : 'Authenticator Code (6 digits)'}
                </Typography>

                {mode === 'disable' && disableUsingBackup ? (
                  <Input
                    placeholder="XXXX-XXXX"
                    autoComplete="off"
                    value={actionCode}
                    onChangeText={(text) => {
                      setActionCode(text.toUpperCase());
                      if (errorText) setErrorText(null);
                    }}
                  />
                ) : (
                  <TwoFactorCodeInput
                    value={actionCode}
                    onChange={(next) => {
                      setActionCode(next);
                      if (errorText) setErrorText(null);
                    }}
                    disabled={isBusy}
                    autoFocus={!user?.hasPassword}
                  />
                )}
              </div>

              {mode === 'disable' ? (
                <div className="flex justify-center">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setActionCode('');
                      setErrorText(null);
                      setDisableUsingBackup((prev) => !prev);
                    }}
                  >
                    {disableUsingBackup
                      ? 'Use 6-digit authenticator code instead'
                      : 'Use a recovery code'}
                  </Button>
                </div>
              ) : null}

              <Button
                variant={mode === 'disable' ? 'destructive' : 'primary'}
                size="lg"
                fullWidth
                loading={isBusy}
                disabled={isBusy}
                onClick={() =>
                  void handleSensitiveAction(
                    mode === 'disable' ? 'disable' : 'regenerate',
                  )
                }
              >
                {mode === 'disable'
                  ? 'Confirm & Disable 2FA'
                  : 'Generate New Recovery Codes'}
              </Button>
            </Card>
          ) : null}
        </main>
      </div>
    </GlobalBackground>
  );
}
