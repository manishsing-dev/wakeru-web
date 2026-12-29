'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AuthSplitShell } from '@/components/auth/AuthSplitShell';
import { useAuth } from '@/features/auth/AuthContext';
import { prepareFirebaseAuth } from '@/lib/firebaseAuthLazy';
import { normalizeApiError } from '@/lib/error';
import { showToast } from '@/stores/toast.store';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Button } from '@/design-system/components/Button';
import { Input } from '@/design-system/components/Input';
import { Typography } from '@/design-system/components/Typography';

function getSafeNextPath(rawNext: string | null): string {
  if (!rawNext || !rawNext.startsWith('/') || rawNext.startsWith('//')) {
    return '/dashboard';
  }
  return rawNext;
}

export function LoginClient() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const prefilledEmail = searchParams.get('email') ?? '';
  const isUnverifiedParam = searchParams.get('unverified') === 'true';
  const recoveryReason = searchParams.get('reason');
  const isSessionRecovery = recoveryReason === 'refresh-unavailable' || recoveryReason === 'session-recovery';
  const nextPath = useMemo(
    () => getSafeNextPath(searchParams.get('next')),
    [searchParams],
  );

  const { login, loginWithGoogle, error, clearError } = useAuth();

  const [email, setEmail] = useState(prefilledEmail);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);

  useEffect(() => {
    clearError();
    prepareFirebaseAuth();
  }, [clearError]);

  useEffect(() => {
    if (!isUnverifiedParam) return;
    showToast.info(
      'Verify Email First',
      'Please check your inbox and verify your email address before logging in.',
    );
  }, [isUnverifiedParam]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password.trim()) {
      showToast.warning(
        'Missing Credentials',
        'Please enter your email and password.',
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const outcome = await login(trimmedEmail, password);
      if (outcome?.requires2FA) {
        const twoFactorHref =
          nextPath !== '/dashboard'
            ? `/two-factor?next=${encodeURIComponent(nextPath)}`
            : '/two-factor';
        router.push(twoFactorHref);
        return;
      }
      router.replace(nextPath);
    } catch (err: unknown) {
      const normalized = normalizeApiError(err);
      if (
        normalized.code === 'EMAIL_NOT_VERIFIED' ||
        normalized.message.toLowerCase().includes('verify your email')
      ) {
        const nextQuery =
          nextPath !== '/dashboard' ? `&next=${encodeURIComponent(nextPath)}` : '';
        router.push(
          `/verify-email?email=${encodeURIComponent(trimmedEmail)}${nextQuery}`,
        );
      } else {
        showToast.error('Login Failed', normalized.message);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    setIsGoogleLoading(true);
    try {
      const outcome = await loginWithGoogle();
      if (outcome?.requires2FA) {
        const twoFactorHref =
          nextPath !== '/dashboard'
            ? `/two-factor?next=${encodeURIComponent(nextPath)}`
            : '/two-factor';
        router.push(twoFactorHref);
        return;
      }

      const appUser = outcome?.user;
      const userKey = appUser?._id || appUser?.firebaseUid;
      let hasSkipped = false;
      if (userKey && typeof window !== 'undefined') {
        try {
          hasSkipped = window.localStorage.getItem(`skipped_password_${userKey}`) === 'true';
        } catch {
          hasSkipped = false;
        }
      }

      if (appUser && !appUser.hasPassword && !hasSkipped) {
        router.replace(
          nextPath !== '/dashboard'
            ? `/set-password?next=${encodeURIComponent(nextPath)}`
            : '/set-password',
        );
        return;
      }

      router.replace(nextPath);
    } catch (err: unknown) {
      showToast.fromError(err, 'Google Sign-In Failed');
    } finally {
      setIsGoogleLoading(false);
    }
  };

  return (
    <AuthSplitShell
      headlineAccent="Travel Together."
      headlineMain="Split Smarter."
      subheadline="The all-in-one group travel expense manager. Log shared bills, track currencies, and settle up with zero friction."
      badgeLabel="SIGN IN"
      pattern="sun"
      formPattern="waves"
    >
      <div className="space-y-6">
        <div className="space-y-1.5">
          <Typography variant="h2" weight="bold" color="textPrimary">
            Welcome back
          </Typography>
          <Typography variant="bodySm" color="textSecondary">
            Sign in to continue managing your group trips and settlements.
          </Typography>
        </div>

        {isSessionRecovery ? (
          <div role="status" className="rounded-xl border p-3 text-sm" style={{
            backgroundColor: 'var(--token-semantic-colors-surface-raised)',
            borderColor: 'var(--token-semantic-colors-border-subtle)',
            color: 'var(--token-semantic-colors-text-secondary)',
          }}>
            Your session could not be refreshed. Sign in again to continue to your Wakeru workspace.
          </div>
        ) : null}

        {error ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border p-3"
            style={{
              backgroundColor: 'var(--token-semantic-colors-feedback-error-background)',
              borderColor: 'var(--token-semantic-colors-feedback-error-border)',
              color: 'var(--token-semantic-colors-feedback-error-text)',
            }}
          >
            <AppIcon name="circle-alert" size={18} className="shrink-0 mt-0.5" />
            <Typography variant="caption" color="danger">
              {error}
            </Typography>
          </div>
        ) : null}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <Input
            id="login-email"
            name="email"
            label="Email Address"
            type="email"
            autoComplete="username"
            spellCheck={false}
            autoCapitalize="none"
            enterKeyHint="next"
            placeholder="name@company.com"
            value={email}
            onChangeText={(value) => {
              setEmail(value);
              clearError();
            }}
            leftIcon={<AppIcon name="mail" size={18} />}
            required
          />

          <Input
            id="login-password"
            name="password"
            label="Password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            enterKeyHint="done"
            placeholder="••••••••"
            value={password}
            onChangeText={(value) => {
              setPassword(value);
              clearError();
            }}
            leftIcon={<AppIcon name="lock" size={18} />}
            rightIcon={
              <button
                type="button"
                aria-pressed={showPassword}
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="p-1.5 rounded-md cursor-pointer"
              >
                <AppIcon name={showPassword ? 'eye-off' : 'eye'} size={18} />
              </button>
            }
            required
          />

          <div className="flex justify-end">
            <Link
              href={
                email.trim()
                  ? `/forgot-password?email=${encodeURIComponent(email.trim())}`
                  : '/forgot-password'
              }
            >
              <Typography variant="caption" weight="bold" color="primary">
                Forgot Password?
              </Typography>
            </Link>
          </div>

          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            loading={isSubmitting}
            disabled={isSubmitting || isGoogleLoading}
            rightIcon={<AppIcon name="arrow-right" size={18} />}
          >
            Log In
          </Button>
        </form>

        <div className="flex items-center gap-3">
          <div
            className="h-px flex-1"
            style={{ backgroundColor: 'var(--token-semantic-colors-border-default)' }}
          />
          <Typography variant="caption" weight="bold" color="textTertiary">
            or continue with
          </Typography>
          <div
            className="h-px flex-1"
            style={{ backgroundColor: 'var(--token-semantic-colors-border-default)' }}
          />
        </div>

        <Button
          type="button"
          variant="outline"
          size="lg"
          fullWidth
          loading={isGoogleLoading}
          disabled={isSubmitting || isGoogleLoading}
          onClick={() => void handleGoogleLogin()}
          leftIcon={<AppIcon name="google" size={18} />}
        >
          Google
        </Button>

        <div className="flex items-center justify-center gap-1.5 pt-2">
          <Typography variant="bodySm" color="textSecondary">
            Don&apos;t have an account?
          </Typography>
          <Link href="/register">
            <Typography variant="bodySm" weight="extrabold" color="primary">
              Register here
            </Typography>
          </Link>
        </div>
      </div>
    </AuthSplitShell>
  );
}
