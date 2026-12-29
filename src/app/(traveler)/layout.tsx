'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/features/auth/AuthContext';
import { useUnreadCount } from '@/hooks/useNotifications';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Button } from '@/design-system/components/Button';
import { GlobalBackground } from '@/design-system/components/GlobalBackground';
import { AppSidebar } from '@/design-system/components/AppSidebar';
import { GlobalHeader } from '@/design-system/components/GlobalHeader';
import { CustomBottomTabBar } from '@/design-system/components/CustomBottomTabBar';
import { useSocket } from '@/hooks/useSocket';

function TravelerShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    isAuthenticated,
    isInitialized,
    loading,
    isRetrying,
    startupPhase,
    startupErrorStep,
    error,
    refreshUser,
    beginSessionRecovery,
  } = useAuth();
  useSocket();
  const { data: unreadCount = 0 } = useUnreadCount();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [waitStage, setWaitStage] = useState<'initial' | 'waking' | 'extended'>('initial');

  const isPublicJoinRoute = pathname.startsWith('/trips/join');
  const isWaitingForSession = !isPublicJoinRoute && (!isInitialized || !isAuthenticated) && !(isInitialized && !loading && !isAuthenticated && error);

  useEffect(() => {
    if (!isWaitingForSession) return;
    const resetTimer = window.setTimeout(() => setWaitStage('initial'), 0);
    const wakingTimer = window.setTimeout(() => setWaitStage('waking'), 2_500);
    const extendedTimer = window.setTimeout(() => setWaitStage('extended'), 7_000);
    return () => {
      window.clearTimeout(resetTimer);
      window.clearTimeout(wakingTimer);
      window.clearTimeout(extendedTimer);
    };
  }, [isWaitingForSession]);

  useEffect(() => {
    if (isPublicJoinRoute) return;
    if (isInitialized && !loading && !isRetrying && !error && !isAuthenticated) {
      const params = new URLSearchParams({ force: '1' });
      if (startupPhase === 'reauthentication_required') params.set('reason', 'refresh-unavailable');
      if (pathname && pathname !== '/dashboard') {
        params.set('next', pathname);
      }
      router.replace(`/login?${params.toString()}`);
    }
  }, [isInitialized, isAuthenticated, loading, isRetrying, error, isPublicJoinRoute, pathname, router, startupPhase]);

  useEffect(() => {
    if (isPublicJoinRoute || typeof window === 'undefined') return;
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        void refreshUser();
      }
    };
    window.addEventListener('pageshow', handlePageShow);
    return () => window.removeEventListener('pageshow', handlePageShow);
  }, [isPublicJoinRoute, refreshUser]);

  const sessionEscapeActions = (
    <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
      <Button variant="outline" size="sm" onClick={beginSessionRecovery}>Sign in again</Button>
      <Link href="/" className="rounded-lg px-3 py-2 text-sm underline" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
        Back to home
      </Link>
    </div>
  );

  if (!isPublicJoinRoute && isInitialized && !loading && !isAuthenticated && error) {
    return (
      <GlobalBackground>
        <div className="flex min-h-dvh items-center justify-center p-6">
          <section
            role="alert"
            className="w-full max-w-md rounded-3xl border p-8 text-center shadow-xl backdrop-blur-xl"
            style={{
              backgroundColor: 'var(--token-semantic-colors-surface-raised)',
              borderColor: 'var(--token-semantic-colors-border-subtle)',
              color: 'var(--token-semantic-colors-text-primary)',
            }}
          >
            <div
              className="mx-auto mb-5 grid h-14 w-14 place-items-center rounded-2xl"
              style={{
                backgroundColor: 'var(--token-semantic-colors-feedback-warning-background)',
                color: 'var(--token-semantic-colors-feedback-warning)',
              }}
            >
              <AppIcon name="circle-alert" size={26} />
            </div>
            <h1 className="text-xl font-bold">
              {startupErrorStep === 'readiness'
                ? 'Wakeru server did not respond in time'
                : "We couldn't verify your session"}
            </h1>
            <p
              className="mt-2 text-sm leading-relaxed"
              style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
            >
              {error}
            </p>
            <Button
              className="mt-6"
              variant="primary"
              loading={isRetrying}
              onClick={() => void refreshUser()}
              leftIcon={<AppIcon name="refresh-cw" size={16} />}
            >
              Check again
            </Button>
            {sessionEscapeActions}
          </section>
        </div>
      </GlobalBackground>
    );
  }

  if (!isPublicJoinRoute && (!isInitialized || !isAuthenticated)) {
    const activeWaitStage = isWaitingForSession ? waitStage : 'initial';
    const statusTitle =
      startupPhase === 'verifying_session'
        ? 'Server is ready'
        : startupPhase === 'waiting_for_server' || activeWaitStage !== 'initial'
          ? 'Waking up Wakeru server'
          : 'Preparing your dashboard';
    const statusDescription =
      startupPhase === 'verifying_session'
        ? 'The backend is awake. Verifying your session and opening your dashboard.'
        : startupPhase === 'waiting_for_server' || activeWaitStage !== 'initial'
          ? 'Waiting for the backend server to become ready. Your dashboard will open automatically once it responds.'
          : 'Checking your session and loading your travel space.';
    return (
      <GlobalBackground>
        <div className="flex min-h-dvh items-center justify-center p-6">
          <section
            role="status"
            aria-live="polite"
            className="w-full max-w-md rounded-3xl border p-8 text-center shadow-xl backdrop-blur-xl"
            style={{
              backgroundColor: 'var(--token-semantic-colors-surface-raised)',
              borderColor: 'var(--token-semantic-colors-border-subtle)',
              color: 'var(--token-semantic-colors-text-primary)',
            }}
          >
            <div
              className="mx-auto mb-5 grid h-14 w-14 place-items-center rounded-2xl"
              style={{
                backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
                color: 'var(--token-semantic-colors-interaction-primary-default)',
              }}
            >
              <span className="h-6 w-6 animate-spin rounded-full border-2 border-current border-t-transparent" />
            </div>
            <p className="text-lg font-bold">{statusTitle}</p>
            <p
              className="mt-2 text-sm"
              style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
            >
              {statusDescription}
            </p>
            <div className="mt-6 space-y-2.5" aria-hidden="true">
              <div className="mx-auto h-2 w-3/4 animate-pulse rounded-full bg-current opacity-10" />
              <div className="mx-auto h-2 w-1/2 animate-pulse rounded-full bg-current opacity-10" />
            </div>
            {activeWaitStage === 'extended' || isRetrying ? (
              <Button
                className="mt-5"
                variant="outline"
                size="sm"
                loading={isRetrying}
                onClick={() => void refreshUser()}
                leftIcon={<AppIcon name="refresh-cw" size={14} />}
              >
                Check again
              </Button>
            ) : null}
            {activeWaitStage === 'extended' || isRetrying ? sessionEscapeActions : null}
          </section>
        </div>
      </GlobalBackground>
    );
  }

  return (
    <GlobalBackground>
      <div data-shell="traveler" className="min-h-dvh flex flex-col">
        <AppSidebar
          collapsed={sidebarCollapsed}
          onToggleCollapsed={() => setSidebarCollapsed((prev) => !prev)}
          mobileOpen={mobileDrawerOpen}
          onMobileClose={() => setMobileDrawerOpen(false)}
        />

        <div
          className={`flex-1 flex flex-col min-h-dvh min-w-0 transition-all duration-300 ease-in-out app-shell-main ${
            sidebarCollapsed ? 'app-shell-main-collapsed' : ''
          }`}
        >
          <GlobalHeader
            onMenuPress={() => setMobileDrawerOpen(true)}
            sidebarCollapsed={sidebarCollapsed}
          />

          <main className="app-main-container flex-1 w-full mx-auto min-w-0 px-3 sm:px-6 py-4 sm:py-6">
            {children}
          </main>
        </div>

        <CustomBottomTabBar
          unreadCount={unreadCount}
          onMenuPress={() => setMobileDrawerOpen(true)}
        />
      </div>
    </GlobalBackground>
  );
}

export default function TravelerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  if (pathname === '/') {
    return <>{children}</>;
  }

  return <TravelerShell>{children}</TravelerShell>;
}
