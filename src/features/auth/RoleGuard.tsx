'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import type { UserRole } from '@/server/types';
import type { IUser } from '@/types/user.types';
import { useAuth } from './AuthContext';
import { usePlatformFlags } from '@/hooks/usePlatformFlags';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Button } from '@/design-system/components/Button';
import { GlobalBackground } from '@/design-system/components/GlobalBackground';
import { GlassCard } from '@/design-system/components/GlassCard';
import { Typography } from '@/design-system/components/Typography';

interface RoleGuardProps {
  children: React.ReactNode;
  allowedRoles: UserRole[];
  portalName: string;
}

function normalizeUserRoles(
  user: IUser | null,
  hasVendorAccount: boolean,
): UserRole[] {
  const roles = new Set<UserRole>();
  if (!user) return [];

  const rawList: string[] = [
    ...(Array.isArray(user.roles) ? user.roles : []),
    ...(user.role ? [user.role] : []),
  ].map((r) => String(r).toLowerCase());

  if (rawList.some((r) => r === 'admin' || r === 'superadmin')) {
    roles.add('ADMIN');
    roles.add('VENDOR');
    roles.add('TRAVELER');
  }
  if (
    hasVendorAccount ||
    rawList.some((r) => r === 'business' || r === 'vendor')
  ) {
    roles.add('VENDOR');
  }
  if (
    roles.size === 0 ||
    rawList.some((r) => r === 'user' || r === 'customer' || r === 'traveler')
  ) {
    roles.add('TRAVELER');
  }

  return Array.from(roles);
}

export function RoleGuard({
  children,
  allowedRoles,
  portalName,
}: RoleGuardProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, hasVendorAccount, loading, isInitialized, switchToVendorSession } = useAuth();
  const { vendorRegistrationEnabled } = usePlatformFlags();
  const [switching, setSwitching] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);

  useEffect(() => {
    if (isInitialized && !loading && !user) {
      const params = new URLSearchParams({ force: '1' });
      if (pathname) {
        params.set('next', pathname);
      }
      router.replace(`/login?${params.toString()}`);
    }
  }, [isInitialized, loading, user, pathname, router]);

  if (loading || !isInitialized) {
    return (
      <GlobalBackground>
        <div className="min-h-dvh flex items-center justify-center p-6">
          <GlassCard variant="prominent" padding="lg" pattern="hero" patternDensity="subtle" className="max-w-sm w-full text-center">
            <div
              className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-2xl"
              style={{
                backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
                color: 'var(--token-semantic-colors-interaction-primary-default)',
              }}
            >
              <span className="h-5 w-5 animate-spin rounded-full border-2 border-current border-t-transparent" />
            </div>
            <Typography variant="body" weight="semibold" color="textPrimary">
              Verifying {portalName} session…
            </Typography>
          </GlassCard>
        </div>
      </GlobalBackground>
    );
  }

  if (!user) {
    return (
      <GlobalBackground>
        <div className="min-h-dvh flex items-center justify-center p-6">
          <GlassCard variant="prominent" padding="lg" pattern="hero" patternDensity="subtle" className="max-w-md w-full space-y-5 text-center">
            <div
              className="mx-auto grid h-14 w-14 place-items-center rounded-2xl"
              style={{
                backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
                color: 'var(--token-semantic-colors-interaction-primary-default)',
              }}
            >
              <AppIcon name="lock" size={24} />
            </div>
            <div className="space-y-1.5">
              <Typography variant="h2" weight="bold" color="textPrimary">
                Sign in to access {portalName}
              </Typography>
              <Typography variant="bodySm" color="textSecondary">
                Your session is protected by HTTP-only authentication cookies.
              </Typography>
            </div>
            <Link href="/login" className="block">
              <Button variant="primary" className="w-full">
                Sign In
              </Button>
            </Link>
          </GlassCard>
        </div>
      </GlobalBackground>
    );
  }

  const resolvedRoles = normalizeUserRoles(user, hasVendorAccount);
  const hasAccess = allowedRoles.some((r) => resolvedRoles.includes(r));

  if (!hasAccess) {
    const wantsVendorPortal = allowedRoles.includes('VENDOR');
    const canActivateVendor = wantsVendorPortal && vendorRegistrationEnabled;
    return (
      <GlobalBackground>
        <div className="min-h-dvh flex items-center justify-center p-6">
          <GlassCard
            variant="prominent"
            padding="lg"
            pattern="hero"
            patternDensity="subtle"
            className="max-w-md w-full space-y-5 text-center"
          >
            <div
              className="mx-auto grid h-14 w-14 place-items-center rounded-2xl border"
              style={{
                backgroundColor: canActivateVendor
                  ? 'var(--token-semantic-colors-interaction-primary-soft)'
                  : 'var(--token-semantic-colors-feedback-warning-background)',
                borderColor: canActivateVendor
                  ? 'var(--token-semantic-colors-border-subtle)'
                  : 'var(--token-semantic-colors-feedback-warning-border)',
                color: canActivateVendor
                  ? 'var(--token-semantic-colors-interaction-primary-default)'
                  : 'var(--token-semantic-colors-feedback-warning-text)',
              }}
            >
              <AppIcon name={canActivateVendor ? 'store' : 'shield-alert'} size={26} />
            </div>
            <div className="space-y-1.5">
              <Typography variant="h2" weight="bold" color="textPrimary">
                {wantsVendorPortal && !vendorRegistrationEnabled
                  ? 'Vendor Registration Paused'
                  : `${portalName} Access Required`}
              </Typography>
              <Typography variant="bodySm" color="textSecondary">
                {wantsVendorPortal && !vendorRegistrationEnabled
                  ? `Signed in as ${user.email}. New vendor onboarding is currently disabled by the platform administrator.`
                  : canActivateVendor
                    ? `Signed in as ${user.email}. Activate your partner profile to open ${portalName}.`
                    : `Signed in as ${user.email}. Required role: ${allowedRoles.join(', ')}.`}
              </Typography>
            </div>
            <div className="space-y-2.5">
              {canActivateVendor ? (
                <>
                  <Button
                    variant="primary"
                    className="w-full"
                    onClick={() => router.push('/vendor/onboarding')}
                  >
                    Start Guided Registration
                  </Button>
                  <Button
                    variant="outline"
                    className="w-full"
                    isLoading={switching}
                    onClick={async () => {
                      setSwitching(true);
                      setSwitchError(null);
                      try {
                        await switchToVendorSession();
                        router.refresh();
                      } catch (err) {
                        setSwitchError(
                          err instanceof Error
                            ? err.message
                            : 'Failed to activate vendor mode',
                        );
                      } finally {
                        setSwitching(false);
                      }
                    }}
                  >
                    {switching ? 'Enabling Vendor Mode…' : 'Activate Vendor Partner Mode'}
                  </Button>
                  {switchError ? (
                    <Typography variant="caption" className="text-error text-center">
                      {switchError}
                    </Typography>
                  ) : null}
                </>
              ) : null}
              <Link href="/dashboard" className="block">
                <Button variant="outline" className="w-full">
                  Return to Traveler Hub
                </Button>
              </Link>
            </div>
          </GlassCard>
        </div>
      </GlobalBackground>
    );
  }

  return <>{children}</>;
}
