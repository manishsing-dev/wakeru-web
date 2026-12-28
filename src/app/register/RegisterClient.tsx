'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AuthSplitShell } from '@/components/auth/AuthSplitShell';
import { useAuth } from '@/features/auth/AuthContext';
import { prepareFirebaseAuth } from '@/lib/firebaseAuthLazy';
import { getDefaultCountryIsoForRegion, validatePhoneInput } from '@/lib/phone';
import { normalizeApiError } from '@/lib/error';
import { useRegionStore } from '@/stores/region.store';
import { showToast } from '@/stores/toast.store';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Button } from '@/design-system/components/Button';
import { Input } from '@/design-system/components/Input';
import { PhoneInput } from '@/design-system/components/PhoneInput';
import { Typography } from '@/design-system/components/Typography';

const REGISTER_FEATURES = [
  {
    icon: 'plane' as const,
    title: 'Collaborative Trips',
    desc: 'Invite friends, track activities, and pool travel funds.',
  },
  {
    icon: 'banknote' as const,
    title: 'Fair Bill Splitting',
    desc: 'Split equal shares, percentages, or custom amounts.',
  },
  {
    icon: 'circle-check' as const,
    title: 'One-Tap Settlement',
    desc: 'Stay transparent with auto-calculated debt reduction.',
  },
];

export function RegisterClient() {
  const router = useRouter();
  const { register, registerWithGoogle, error, clearError } = useAuth();

  const regionCode = useRegionStore((s) => s.regionCode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);

  useEffect(() => {
    clearError();
    prepareFirebaseAuth();
  }, [clearError]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();

    if (!trimmedName || !trimmedEmail || !password) {
      showToast.warning('Required Fields', 'Please fill in all fields.');
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(trimmedEmail)) {
      showToast.warning('Invalid Email', 'Please enter a valid email address.');
      return;
    }

    if (password.length < 6) {
      showToast.warning(
        'Weak Password',
        'Password must be at least 6 characters long.',
      );
      return;
    }

    const phoneCheck = validatePhoneInput(
      phone,
      getDefaultCountryIsoForRegion(regionCode),
    );
    if (!phoneCheck.valid) {
      showToast.warning(
        'Invalid Phone Number',
        phoneCheck.error || 'Enter a valid phone number.',
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const outcome = await register(trimmedEmail, password, trimmedName, phoneCheck.e164);
      if (outcome?.requires2FA) {
        router.push('/two-factor');
        return;
      }
      if (outcome?.user) {
        showToast.success('Welcome Back!', 'Your verified account is ready.');
        router.replace('/dashboard');
        return;
      }
      showToast.success(
        'Verify Your Email',
        'A verification link has been sent to your email address.',
      );
      router.replace(`/verify-email?email=${encodeURIComponent(trimmedEmail)}`);
    } catch (err: unknown) {
      const normalized = normalizeApiError(err);
      showToast.error('Registration Notice', normalized.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    setIsGoogleLoading(true);
    try {
      const outcome = await registerWithGoogle();
      if (outcome?.requires2FA) {
        router.push('/two-factor');
        return;
      }
      if (outcome?.user && !outcome.user.hasPassword) {
        router.replace('/set-password');
        return;
      }
      router.replace('/dashboard');
    } catch (err: unknown) {
      showToast.fromError(err, 'Google Sign-In Failed');
    } finally {
      setIsGoogleLoading(false);
    }
  };

  return (
    <AuthSplitShell
      headlineAccent="Start Planning."
      headlineMain="Split with Ease."
      subheadline="Plan shared itineraries, log hotel and dining bills as they happen, and settle group balances cleanly."
      badgeLabel="SIGN UP"
      pattern="waves"
      formPattern="dunes"
      features={REGISTER_FEATURES}
    >
      <div className="space-y-6">
        <div className="space-y-1.5">
          <Typography variant="h2" weight="bold" color="textPrimary">
            Create your account
          </Typography>
          <Typography variant="bodySm" color="textSecondary">
            Start splitting travel costs transparently in seconds.
          </Typography>
        </div>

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
            id="register-name"
            name="name"
            label="Full Name"
            type="text"
            autoComplete="name"
            enterKeyHint="next"
            placeholder="John Doe"
            value={name}
            onChangeText={(value) => {
              setName(value);
              clearError();
            }}
            leftIcon={<AppIcon name="user" size={18} />}
            required
          />

          <Input
            id="register-email"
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

          <PhoneInput
            label="Phone Number (Optional)"
            value={phone}
            onChange={(nextVal) => {
              setPhone(nextVal);
              clearError();
            }}
          />

          <Input
            id="register-password"
            name="password"
            label="Password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            minLength={6}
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

          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            loading={isSubmitting}
            disabled={isSubmitting || isGoogleLoading}
            leftIcon={<AppIcon name="user-plus" size={18} />}
          >
            Create Account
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
            Already have an account?
          </Typography>
          <Link href="/login">
            <Typography variant="bodySm" weight="extrabold" color="primary">
              Log In
            </Typography>
          </Link>
        </div>
      </div>
    </AuthSplitShell>
  );
}
