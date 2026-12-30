'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { authApi } from '@/api/auth';
import { useAuth } from '@/features/auth/AuthContext';
import { queryKeys } from '@/hooks/queryKeys';
import { appAlert, showConfirmDialog } from '@/stores/dialog.store';
import { showToast } from '@/stores/toast.store';
import type { Session } from '@/types/auth.types';
import { AppIcon, type AppIconName } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { EmptyState, RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
import { GlobalBackground } from '@/design-system/components/GlobalBackground';
import { FilterBar } from '@/design-system/components/FilterBar';
import { Typography } from '@/design-system/components/Typography';

type DeviceCategory = 'all' | 'desktop' | 'mobile';

interface ParsedDevice {
  os: string;
  browser: string;
  category: Exclude<DeviceCategory, 'all'>;
  iconName: AppIconName;
}

type EnrichedSession = Session & {
  isCurrent?: boolean;
  location?: string;
};

function parseDeviceString(deviceString: string): ParsedDevice {
  if (!deviceString) {
    return {
      os: 'Unknown Device',
      browser: 'Unknown Client',
      category: 'desktop',
      iconName: 'smartphone',
    };
  }

  const str = deviceString.toLowerCase();
  let os = 'Unknown OS';
  let browser = 'Mobile App / Web';
  let category: Exclude<DeviceCategory, 'all'> = 'desktop';
  let iconName: AppIconName = 'grid';

  if (str.includes('iphone') || str.includes('ios')) {
    os = 'iPhone';
    category = 'mobile';
    iconName = 'smartphone';
  } else if (str.includes('ipad')) {
    os = 'iPad';
    category = 'mobile';
    iconName = 'smartphone';
  } else if (str.includes('android')) {
    os = 'Android';
    category = 'mobile';
    iconName = 'smartphone';
  } else if (str.includes('macintosh') || str.includes('mac os')) {
    os = 'macOS';
    category = 'desktop';
    iconName = 'grid';
  } else if (str.includes('windows')) {
    os = 'Windows';
    category = 'desktop';
    iconName = 'grid';
  } else if (str.includes('linux')) {
    os = 'Linux';
    category = 'desktop';
    iconName = 'grid';
  } else if (str.includes('postman')) {
    os = 'API Client';
    category = 'desktop';
    iconName = 'sliders';
  }

  if (str.includes('chrome')) {
    browser = 'Chrome';
  } else if (str.includes('safari') && !str.includes('chrome')) {
    browser = 'Safari';
  } else if (str.includes('firefox')) {
    browser = 'Firefox';
  } else if (str.includes('edge')) {
    browser = 'Edge';
  } else if (str.includes('okhttp') || str.includes('postman')) {
    browser = 'System Client';
  } else if (str.includes('wakeru')) {
    browser = 'Wakeru App';
  }

  return { os, browser, category, iconName };
}

function getRelativeTime(dateString: string): string {
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return 'Active';
  const diffMs = Date.now() - date.getTime();
  const diffMins = Math.floor(diffMs / 60_000);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins} min ago`;
  if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? 's' : ''} ago`;
  if (diffDays === 1) return 'Yesterday';
  return `${diffDays} days ago`;
}

function formatExactDate(dateString: string): string {
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return dateString;
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function normalizeSessionsList(raw: unknown): EnrichedSession[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => {
    if (
      item &&
      typeof item === 'object' &&
      'token' in item &&
      item.token &&
      typeof item.token === 'object'
    ) {
      return item.token as EnrichedSession;
    }
    return item as EnrichedSession;
  });
}

export function SessionsClient() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { logoutAll } = useAuth();

  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [deviceFilter, setDeviceFilter] = useState<DeviceCategory>('all');

  const sessionsQuery = useQuery({
    queryKey: queryKeys.auth.sessions,
    queryFn: async () => {
      const res = await authApi.getSessions();
      if (!res.success || !res.data?.sessions) {
        throw new Error(res.message || 'Failed to fetch sessions');
      }
      return normalizeSessionsList(res.data.sessions);
    },
    staleTime: 30_000,
  });

  const sessions = useMemo(() => sessionsQuery.data ?? [], [sessionsQuery.data]);

  const rows = useMemo(() => {
    const hasExplicitCurrent = sessions.some((s) => Boolean(s.isCurrent));
    return sessions.map((session, index) => {
      const parsed = parseDeviceString(session.device);
      const isCurrent = hasExplicitCurrent ? Boolean(session.isCurrent) : index === 0;
      return {
        session,
        parsed,
        isCurrent,
      };
    });
  }, [sessions]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter(({ session, parsed }) => {
      if (deviceFilter !== 'all' && parsed.category !== deviceFilter) {
        return false;
      }
      if (!q) return true;
      return (
        parsed.os.toLowerCase().includes(q) ||
        parsed.browser.toLowerCase().includes(q) ||
        (session.ip || '').toLowerCase().includes(q) ||
        (session.location || '').toLowerCase().includes(q)
      );
    });
  }, [rows, deviceFilter, searchQuery]);

  const currentRow = rows.find((r) => r.isCurrent) ?? rows[0];
  const otherSessionsCount = Math.max(0, rows.length - (currentRow ? 1 : 0));

  const handleLogoutSession = (token: string, deviceLabel: string) => {
    showConfirmDialog({
      title: 'Revoke Session',
      message: `Are you sure you want to sign out of ${deviceLabel}?`,
      confirmLabel: 'Sign Out',
      destructive: true,
      onConfirm: () => {
        void (async () => {
          try {
            setActionLoading(token);
            const res = await authApi.logout(token);
            if (!res.success) {
              throw new Error(res.message || 'Failed to revoke session.');
            }
            queryClient.setQueryData<EnrichedSession[]>(
              queryKeys.auth.sessions,
              (prev = []) => prev.filter((s) => s.token !== token),
            );
            showToast.success('Session Revoked', 'That device has been signed out.');
          } catch (error: unknown) {
            const msg =
              error instanceof Error
                ? error.message
                : 'Failed to revoke session.';
            appAlert('Error', msg);
          } finally {
            setActionLoading(null);
          }
        })();
      },
    });
  };

  const handleLogoutAll = () => {
    showConfirmDialog({
      title: 'Sign out of all other devices',
      message:
        'Are you sure you want to log out from ALL devices? You will need to log in again on those devices.',
      confirmLabel: 'Sign Out All',
      destructive: true,
      onConfirm: () => {
        void (async () => {
          try {
            setActionLoading('all');
            await logoutAll();
            router.replace('/login');
          } catch (error: unknown) {
            const msg =
              error instanceof Error
                ? error.message
                : 'Failed to sign out all devices.';
            appAlert('Error', msg);
            setActionLoading(null);
          }
        })();
      },
    });
  };

  return (
    <GlobalBackground disableWallpaper>
      <div
        className="min-h-dvh w-full"
        style={{ backgroundColor: 'var(--token-semantic-colors-surface-background)' }}
      >
        <div className="workspace-page space-y-5 p-4 sm:p-6">
          {/* Top Header */}
          <header className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => router.back()}
                leftIcon={<AppIcon name="arrow-left" size={16} />}
              >
                Back
              </Button>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Typography variant="h2" weight="bold" color="textPrimary" truncate>
                    Active Sessions &amp; Devices
                  </Typography>
                  <Badge variant="success" size="sm">
                    Protected
                  </Badge>
                </div>
                <Typography variant="caption" color="textSecondary" truncate>
                  Inspect signed-in browsers and phones, and revoke unrecognized access.
                </Typography>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                isLoading={sessionsQuery.isFetching && !sessionsQuery.isLoading}
                onClick={() => void sessionsQuery.refetch()}
                leftIcon={<AppIcon name="refresh-cw" size={14} />}
              >
                Refresh
              </Button>
              {otherSessionsCount > 0 ? (
                <Button
                  variant="danger"
                  size="sm"
                  isLoading={actionLoading === 'all'}
                  onClick={handleLogoutAll}
                  leftIcon={<AppIcon name="log-out" size={14} />}
                >
                  Sign Out All
                </Button>
              ) : null}
            </div>
          </header>

          {sessionsQuery.isLoading ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Skeleton height={80} />
                <Skeleton height={80} />
                <Skeleton height={80} />
                <Skeleton height={80} />
              </div>
              <Skeleton height={300} />
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                <div className="lg:col-span-7">
                  <Skeleton height={160} />
                </div>
                <div className="lg:col-span-5">
                  <Skeleton height={160} />
                </div>
              </div>
            </div>
          ) : sessionsQuery.isError ? (
            <RetryErrorState
              title="Could not load active sessions"
              message={
                sessionsQuery.error instanceof Error
                  ? sessionsQuery.error.message
                  : 'Please check your connection and try again.'
              }
              onRetry={() => void sessionsQuery.refetch()}
            />
          ) : (
            <>
              {/* 4-Column KPI Grid */}
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {[
                  {
                    label: 'SECURITY STATUS',
                    value: 'Excellent',
                    sub: 'No suspicious activity detected',
                    icon: 'shield-check' as AppIconName,
                    positive: true,
                  },
                  {
                    label: 'ACTIVE SESSIONS',
                    value: String(rows.length),
                    sub:
                      otherSessionsCount > 0
                        ? `1 current · ${otherSessionsCount} other`
                        : 'Only this device signed in',
                    icon: 'grid' as AppIconName,
                    positive: false,
                  },
                  {
                    label: 'THIS DEVICE',
                    value: currentRow ? currentRow.parsed.os : '--',
                    sub: currentRow ? currentRow.parsed.browser : 'No active session',
                    icon: currentRow ? currentRow.parsed.iconName : ('smartphone' as AppIconName),
                    positive: false,
                  },
                  {
                    label: 'LAST ACTIVITY',
                    value:
                      sessions.length > 0
                        ? getRelativeTime(sessions[0].lastActive)
                        : '--',
                    sub:
                      sessions.length > 0
                        ? formatExactDate(sessions[0].lastActive)
                        : 'No recent activity',
                    icon: 'clock' as AppIconName,
                    positive: false,
                  },
                ].map((kpi) => (
                  <Card key={kpi.label} variant="outlined" padding="sm" className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="font-mono font-bold uppercase"
                        style={{
                          fontSize: 'var(--token-semantic-typography-overline-size)',
                          letterSpacing: 'var(--token-primitive-letter-spacing-label)',
                          color: 'var(--token-semantic-colors-text-tertiary)',
                        }}
                      >
                        {kpi.label}
                      </span>
                      <AppIcon
                        name={kpi.icon}
                        size={15}
                        color={
                          kpi.positive
                            ? 'var(--token-semantic-colors-feedback-success-text)'
                            : 'var(--token-semantic-colors-text-tertiary)'
                        }
                      />
                    </div>
                    <p
                      className="truncate text-lg font-extrabold tracking-tight tabular-nums sm:text-xl"
                      style={{
                        color: kpi.positive
                          ? 'var(--token-semantic-colors-feedback-success-text)'
                          : 'var(--token-semantic-colors-text-primary)',
                      }}
                    >
                      {kpi.value}
                    </p>
                    <p
                      className="truncate text-[11px]"
                      style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                    >
                      {kpi.sub}
                    </p>
                  </Card>
                ))}
              </div>

              {/* Structured Sessions Data Table Card */}
              <section
                aria-label="Signed-in devices table"
                className="overflow-hidden border"
                style={{
                  borderRadius: 'var(--token-semantic-radii-card)',
                  borderColor: 'var(--token-semantic-colors-border-subtle)',
                  backgroundColor: 'var(--token-semantic-colors-surface-raised)',
                  boxShadow: 'var(--token-semantic-shadows-card)',
                }}
              >
                {/* Table Toolbar */}
                <div
                  className="flex flex-col justify-between gap-3 border-b px-4 py-3.5 sm:flex-row sm:items-center sm:px-5"
                  style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                >
                  <div className="flex items-center gap-2">
                    <Typography variant="h3" weight="bold" color="textPrimary">
                      Signed-In Devices
                    </Typography>
                    <Badge variant="neutral" size="sm">
                      {filteredRows.length}
                    </Badge>
                  </div>

                  <div className="w-full min-w-0 sm:max-w-lg sm:flex-1">
                    <FilterBar
                      searchValue={searchQuery}
                      onSearchChange={setSearchQuery}
                      searchPlaceholder="Filter OS, browser, or IP..."
                      searchLabel="Filter OS, browser, or IP"
                      activeFilterCount={Number(deviceFilter !== 'all')}
                      onResetFilters={() => setDeviceFilter('all')}
                    >
                      <div
                        role="tablist"
                        aria-label="Filter device type"
                        className="flex shrink-0 items-center gap-1 border p-1"
                        style={{
                          borderRadius: 'var(--token-semantic-radii-pill)',
                          borderColor: 'var(--token-semantic-colors-border-subtle)',
                          backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                        }}
                      >
                        {(
                          [
                            { key: 'all', label: 'All' },
                            { key: 'desktop', label: 'Desktop' },
                            { key: 'mobile', label: 'Mobile' },
                          ] as const
                        ).map((tab) => {
                          const active = deviceFilter === tab.key;
                          return (
                            <button
                              key={tab.key}
                              type="button"
                              role="tab"
                              aria-selected={active}
                              onClick={() => setDeviceFilter(tab.key)}
                              className="cursor-pointer rounded-full px-2.5 py-1 text-xs font-semibold transition-colors"
                              style={{
                                backgroundColor: active
                                  ? 'var(--token-semantic-colors-interaction-primary-default)'
                                  : 'transparent',
                                color: active
                                  ? 'var(--token-semantic-colors-interaction-on-primary)'
                                  : 'var(--token-semantic-colors-text-secondary)',
                              }}
                            >
                              {tab.label}
                            </button>
                          );
                        })}
                      </div>
                    </FilterBar>
                  </div>
                </div>

                {filteredRows.length === 0 ? (
                  <div className="p-6">
                    <EmptyState
                      compact
                      contained={false}
                      icon="shield-check"
                      title={
                        rows.length === 0
                          ? 'No active sessions'
                          : 'No matching devices'
                      }
                      description={
                        rows.length === 0
                          ? 'Your active session details will appear here.'
                          : 'Try clearing your search or device filter.'
                      }
                      actionLabel={rows.length > 0 ? 'Clear Filters' : undefined}
                      onAction={
                        rows.length > 0
                          ? () => {
                              setSearchQuery('');
                              setDeviceFilter('all');
                            }
                          : undefined
                      }
                    />
                  </div>
                ) : (
                  <>
                    {/* Desktop Table View */}
                    <div className="hidden overflow-x-auto md:block">
                      <table className="w-full border-collapse text-left">
                        <thead>
                          <tr
                            className="border-b font-mono uppercase"
                            style={{
                              borderColor: 'var(--token-semantic-colors-border-subtle)',
                              backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                              color: 'var(--token-semantic-colors-text-tertiary)',
                              fontSize: 'var(--token-semantic-typography-overline-size)',
                              letterSpacing: 'var(--token-primitive-letter-spacing-label)',
                            }}
                          >
                            <th scope="col" className="px-5 py-3 font-bold">
                              Device &amp; Client
                            </th>
                            <th scope="col" className="px-4 py-3 font-bold">
                              IP &amp; Network
                            </th>
                            <th scope="col" className="px-4 py-3 font-bold">
                              Last Active
                            </th>
                            <th scope="col" className="px-4 py-3 font-bold">
                              Status
                            </th>
                            <th scope="col" className="px-5 py-3 text-right font-bold">
                              Action
                            </th>
                          </tr>
                        </thead>

                        <tbody>
                          {filteredRows.map(({ session, parsed, isCurrent }, idx) => {
                            const isRevoking = actionLoading === session.token;
                            return (
                              <tr
                                key={session.token || `${parsed.os}-${idx}`}
                                className="transition-colors hover:bg-surface-muted"
                                style={{
                                  borderTop:
                                    idx > 0
                                      ? '1px solid var(--token-semantic-colors-border-subtle)'
                                      : undefined,
                                  backgroundColor: isCurrent
                                    ? 'var(--token-semantic-colors-interaction-primary-soft)'
                                    : undefined,
                                }}
                              >
                                {/* Device & Client */}
                                <td className="px-5 py-3.5">
                                  <div className="flex items-center gap-3">
                                    <span
                                      aria-hidden="true"
                                      className="inline-flex h-9 w-9 shrink-0 items-center justify-center border"
                                      style={{
                                        borderRadius: 'var(--token-semantic-radii-control)',
                                        borderColor: isCurrent
                                          ? 'var(--token-semantic-colors-feedback-success-border)'
                                          : 'var(--token-semantic-colors-border-subtle)',
                                        backgroundColor: isCurrent
                                          ? 'var(--token-semantic-colors-feedback-success-background)'
                                          : 'var(--token-semantic-colors-surface-sunken)',
                                        color: isCurrent
                                          ? 'var(--token-semantic-colors-feedback-success-text)'
                                          : 'var(--token-semantic-colors-text-secondary)',
                                      }}
                                    >
                                      <AppIcon name={parsed.iconName} size={17} />
                                    </span>
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-2">
                                        <span
                                          className="truncate text-sm font-bold"
                                          style={{
                                            color: 'var(--token-semantic-colors-text-primary)',
                                          }}
                                        >
                                          {parsed.os}
                                        </span>
                                        {isCurrent ? (
                                          <Badge variant="success" size="sm">
                                            This Device
                                          </Badge>
                                        ) : null}
                                      </div>
                                      <p
                                        className="truncate text-xs"
                                        style={{
                                          color: 'var(--token-semantic-colors-text-secondary)',
                                        }}
                                      >
                                        {parsed.browser}
                                      </p>
                                    </div>
                                  </div>
                                </td>

                                {/* IP & Network */}
                                <td className="px-4 py-3.5">
                                  <span
                                    className="inline-block rounded border px-2 py-0.5 font-mono text-xs font-semibold tabular-nums"
                                    style={{
                                      borderColor: 'var(--token-semantic-colors-border-subtle)',
                                      backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                                      color: 'var(--token-semantic-colors-text-primary)',
                                    }}
                                  >
                                    {session.ip || 'Unknown IP'}
                                  </span>
                                  {session.location ? (
                                    <p
                                      className="mt-1 text-xs"
                                      style={{
                                        color: 'var(--token-semantic-colors-text-tertiary)',
                                      }}
                                    >
                                      {session.location}
                                    </p>
                                  ) : null}
                                </td>

                                {/* Last Active */}
                                <td className="px-4 py-3.5 tabular-nums">
                                  {isCurrent ? (
                                    <span
                                      className="text-xs font-bold"
                                      style={{
                                        color: 'var(--token-semantic-colors-feedback-success-text)',
                                      }}
                                    >
                                      Online Now
                                    </span>
                                  ) : (
                                    <div>
                                      <p
                                        className="text-xs font-semibold"
                                        style={{
                                          color: 'var(--token-semantic-colors-text-primary)',
                                        }}
                                      >
                                        {getRelativeTime(session.lastActive)}
                                      </p>
                                      <p
                                        className="text-[11px]"
                                        style={{
                                          color: 'var(--token-semantic-colors-text-tertiary)',
                                        }}
                                      >
                                        {formatExactDate(session.lastActive)}
                                      </p>
                                    </div>
                                  )}
                                </td>

                                {/* Status */}
                                <td className="px-4 py-3.5">
                                  <Badge variant={isCurrent ? 'success' : 'neutral'} size="sm">
                                    {isCurrent ? 'Current' : 'Active'}
                                  </Badge>
                                </td>

                                {/* Action */}
                                <td className="px-5 py-3.5 text-right">
                                  {isCurrent ? (
                                    <span
                                      className="text-xs font-medium"
                                      style={{
                                        color: 'var(--token-semantic-colors-text-tertiary)',
                                      }}
                                    >
                                      Active session
                                    </span>
                                  ) : (
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      isLoading={isRevoking}
                                      disabled={actionLoading !== null && !isRevoking}
                                      onClick={() =>
                                        handleLogoutSession(
                                          session.token,
                                          `${parsed.os} (${parsed.browser})`,
                                        )
                                      }
                                    >
                                      Sign Out
                                    </Button>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile Structured Grid Cards */}
                    <div className="grid grid-cols-1 gap-2.5 p-3.5 md:hidden">
                      {filteredRows.map(({ session, parsed, isCurrent }, idx) => {
                        const isRevoking = actionLoading === session.token;
                        return (
                          <article
                            key={session.token || `mobile-${parsed.os}-${idx}`}
                            className="space-y-3 border p-3.5"
                            style={{
                              borderRadius: 'var(--token-semantic-radii-control)',
                              borderColor: isCurrent
                                ? 'var(--token-semantic-colors-feedback-success-border)'
                                : 'var(--token-semantic-colors-border-subtle)',
                              backgroundColor: isCurrent
                                ? 'var(--token-semantic-colors-interaction-primary-soft)'
                                : 'var(--token-semantic-colors-surface-sunken)',
                            }}
                          >
                            <div className="flex items-start justify-between gap-2.5">
                              <div className="flex min-w-0 items-center gap-2.5">
                                <span
                                  aria-hidden="true"
                                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center border"
                                  style={{
                                    borderRadius: 'var(--token-semantic-radii-control)',
                                    borderColor: 'var(--token-semantic-colors-border-subtle)',
                                    backgroundColor: 'var(--token-semantic-colors-surface-raised)',
                                    color: isCurrent
                                      ? 'var(--token-semantic-colors-feedback-success-text)'
                                      : 'var(--token-semantic-colors-text-secondary)',
                                  }}
                                >
                                  <AppIcon name={parsed.iconName} size={17} />
                                </span>
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <p
                                      className="truncate text-sm font-bold"
                                      style={{
                                        color: 'var(--token-semantic-colors-text-primary)',
                                      }}
                                    >
                                      {parsed.os}
                                    </p>
                                    {isCurrent ? (
                                      <Badge variant="success" size="sm">
                                        This Device
                                      </Badge>
                                    ) : null}
                                  </div>
                                  <p
                                    className="truncate text-xs"
                                    style={{
                                      color: 'var(--token-semantic-colors-text-secondary)',
                                    }}
                                  >
                                    {parsed.browser}
                                  </p>
                                </div>
                              </div>

                              {!isCurrent ? (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  isLoading={isRevoking}
                                  disabled={actionLoading !== null && !isRevoking}
                                  onClick={() =>
                                    handleLogoutSession(
                                      session.token,
                                      `${parsed.os} (${parsed.browser})`,
                                    )
                                  }
                                >
                                  Sign Out
                                </Button>
                              ) : null}
                            </div>

                            <div
                              className="grid grid-cols-2 gap-2 border-t pt-2.5 text-xs"
                              style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                            >
                              <div>
                                <span
                                  className="block text-[10px] font-semibold uppercase"
                                  style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                                >
                                  IP Address
                                </span>
                                <span
                                  className="font-mono font-semibold tabular-nums"
                                  style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                                >
                                  {session.ip || 'Unknown IP'}
                                </span>
                              </div>
                              <div>
                                <span
                                  className="block text-[10px] font-semibold uppercase"
                                  style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                                >
                                  Last Active
                                </span>
                                <span
                                  className="font-semibold tabular-nums"
                                  style={{
                                    color: isCurrent
                                      ? 'var(--token-semantic-colors-feedback-success-text)'
                                      : 'var(--token-semantic-colors-text-primary)',
                                  }}
                                >
                                  {isCurrent
                                    ? 'Online Now'
                                    : getRelativeTime(session.lastActive)}
                                </span>
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  </>
                )}
              </section>

              {/* Bottom 2-Column Security Grid & Global Revocation */}
              <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-12">
                <Card variant="outlined" padding="md" className="space-y-3 lg:col-span-7">
                  <div className="flex items-center justify-between gap-2">
                    <Typography variant="h3" weight="bold" color="textPrimary">
                      Security Best Practices
                    </Typography>
                    <Badge variant="info" size="sm">
                      4 Checks
                    </Badge>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {[
                      {
                        title: 'Enable Two-Factor Auth',
                        desc: 'Protect logins with TOTP codes',
                        href: '/profile/two-factor',
                      },
                      {
                        title: 'Use a Strong Password',
                        desc: 'Update credentials periodically',
                        href: '/profile/change-password',
                      },
                      {
                        title: 'Review Active Devices',
                        desc: 'Sign out unrecognized browsers',
                      },
                      {
                        title: 'Never Share OTPs',
                        desc: 'Wakeru never asks for verification codes',
                      },
                    ].map((tip) => (
                      <div
                        key={tip.title}
                        className="flex items-start justify-between gap-2 border p-3"
                        style={{
                          borderRadius: 'var(--token-semantic-radii-control)',
                          borderColor: 'var(--token-semantic-colors-border-subtle)',
                          backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                        }}
                      >
                        <div className="flex min-w-0 items-start gap-2.5">
                          <AppIcon
                            name="check-circle"
                            size={15}
                            className="mt-0.5 shrink-0"
                            color="var(--token-semantic-colors-feedback-success-text)"
                          />
                          <div className="min-w-0">
                            <p
                              className="truncate text-xs font-bold"
                              style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                            >
                              {tip.title}
                            </p>
                            <p
                              className="text-[11px]"
                              style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                            >
                              {tip.desc}
                            </p>
                          </div>
                        </div>
                        {tip.href ? (
                          <button
                            type="button"
                            onClick={() => router.push(tip.href!)}
                            aria-label={`Open ${tip.title}`}
                            className="shrink-0 cursor-pointer rounded p-1 transition-colors hover:bg-surface-muted"
                            style={{ color: 'var(--token-semantic-colors-text-link)' }}
                          >
                            <AppIcon name="arrow-right" size={14} />
                          </button>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </Card>

                <Card
                  variant="outlined"
                  padding="md"
                  className="flex flex-col justify-between gap-4 lg:col-span-5"
                  style={{
                    borderColor:
                      otherSessionsCount > 0
                        ? 'var(--token-semantic-colors-feedback-error-border)'
                        : 'var(--token-semantic-colors-border-subtle)',
                    backgroundColor:
                      otherSessionsCount > 0
                        ? 'var(--token-semantic-colors-feedback-error-background)'
                        : 'var(--token-semantic-colors-surface-raised)',
                  }}
                >
                  <div className="flex items-start gap-3">
                    <AppIcon
                      name="alert-triangle"
                      size={20}
                      className="mt-0.5 shrink-0"
                      color={
                        otherSessionsCount > 0
                          ? 'var(--token-semantic-colors-feedback-error-text)'
                          : 'var(--token-semantic-colors-text-tertiary)'
                      }
                    />
                    <div className="space-y-1">
                      <Typography
                        variant="body"
                        weight="bold"
                        color={otherSessionsCount > 0 ? 'danger' : 'textPrimary'}
                      >
                        Global Session Sign-Out
                      </Typography>
                      <Typography variant="caption" color="textSecondary">
                        {otherSessionsCount > 0
                          ? 'Notice an unfamiliar login? Revoke access across all signed-in devices immediately.'
                          : 'All other devices are already signed out. Only your current session is active.'}
                      </Typography>
                    </div>
                  </div>

                  <Button
                    variant={otherSessionsCount > 0 ? 'danger' : 'outline'}
                    size="md"
                    fullWidth
                    disabled={otherSessionsCount === 0}
                    isLoading={actionLoading === 'all'}
                    onClick={handleLogoutAll}
                    leftIcon={<AppIcon name="log-out" size={15} />}
                  >
                    Sign Out All Devices
                  </Button>
                </Card>
              </div>
            </>
          )}
        </div>
      </div>
    </GlobalBackground>
  );
}

// 'use client';

// import React, { useState } from 'react';
// import { useRouter } from 'next/navigation';
// import { useQuery, useQueryClient } from '@tanstack/react-query';
// import { authApi } from '@/api/auth';
// import { useAuth } from '@/features/auth/AuthContext';
// import { queryKeys } from '@/hooks/queryKeys';
// import { appAlert, showConfirmDialog } from '@/stores/dialog.store';
// import { showToast } from '@/stores/toast.store';
// import type { Session } from '@/types/auth.types';
// import { AppIcon, type AppIconName } from '@/design-system/components/AppIcon';
// import { Badge } from '@/design-system/components/Badge';
// import { Button } from '@/design-system/components/Button';
// import { RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
// import { GlassCard } from '@/design-system/components/GlassCard';
// import { GlobalBackground } from '@/design-system/components/GlobalBackground';
// import { Typography } from '@/design-system/components/Typography';

// interface ParsedDevice {
//   os: string;
//   browser: string;
//   iconName: AppIconName;
// }

// function parseDeviceString(deviceString: string): ParsedDevice {
//   if (!deviceString) {
//     return {
//       os: 'Unknown Device',
//       browser: 'Unknown Client',
//       iconName: 'smartphone',
//     };
//   }

//   const str = deviceString.toLowerCase();
//   let os = 'Unknown OS';
//   let browser = 'Mobile App / Web';
//   let iconName: AppIconName = 'smartphone';

//   if (str.includes('iphone') || str.includes('ios')) {
//     os = 'iPhone';
//     iconName = 'smartphone';
//   } else if (str.includes('ipad')) {
//     os = 'iPad';
//     iconName = 'smartphone';
//   } else if (str.includes('android')) {
//     os = 'Android';
//     iconName = 'smartphone';
//   } else if (str.includes('macintosh') || str.includes('mac os')) {
//     os = 'macOS';
//     iconName = 'grid';
//   } else if (str.includes('windows')) {
//     os = 'Windows';
//     iconName = 'grid';
//   } else if (str.includes('linux')) {
//     os = 'Linux';
//     iconName = 'grid';
//   } else if (str.includes('postman')) {
//     os = 'API Client';
//     iconName = 'sliders';
//   }

//   if (str.includes('chrome')) {
//     browser = 'Chrome';
//   } else if (str.includes('safari') && !str.includes('chrome')) {
//     browser = 'Safari';
//   } else if (str.includes('firefox')) {
//     browser = 'Firefox';
//   } else if (str.includes('edge')) {
//     browser = 'Edge';
//   } else if (str.includes('okhttp') || str.includes('postman')) {
//     browser = 'System Client';
//   } else if (str.includes('wakeru')) {
//     browser = 'Wakeru App';
//   }

//   return { os, browser, iconName };
// }

// function getRelativeTime(dateString: string): string {
//   const date = new Date(dateString);
//   if (Number.isNaN(date.getTime())) return 'Active';
//   const diffMs = Date.now() - date.getTime();
//   const diffMins = Math.floor(diffMs / 60_000);
//   const diffHours = Math.floor(diffMins / 60);
//   const diffDays = Math.floor(diffHours / 24);

//   if (diffMins < 1) return 'Just now';
//   if (diffMins < 60) return `${diffMins} min ago`;
//   if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? 's' : ''} ago`;
//   if (diffDays === 1) return 'Yesterday';
//   return `${diffDays} days ago`;
// }

// function formatExactDate(dateString: string): string {
//   const date = new Date(dateString);
//   if (Number.isNaN(date.getTime())) return dateString;
//   return date.toLocaleString(undefined, {
//     year: 'numeric',
//     month: 'short',
//     day: 'numeric',
//     hour: '2-digit',
//     minute: '2-digit',
//   });
// }

// function normalizeSessionsList(raw: unknown): Session[] {
//   if (!Array.isArray(raw)) return [];
//   return raw.map((item) => {
//     if (
//       item &&
//       typeof item === 'object' &&
//       'token' in item &&
//       item.token &&
//       typeof item.token === 'object'
//     ) {
//       return item.token as Session;
//     }
//     return item as Session;
//   });
// }

// export function SessionsClient() {
//   const router = useRouter();
//   const queryClient = useQueryClient();
//   const { logoutAll } = useAuth();
//   const [actionLoading, setActionLoading] = useState<string | null>(null);

//   const sessionsQuery = useQuery({
//     queryKey: queryKeys.auth.sessions,
//     queryFn: async () => {
//       const res = await authApi.getSessions();
//       if (!res.success || !res.data?.sessions) {
//         throw new Error(res.message || 'Failed to fetch sessions');
//       }
//       return normalizeSessionsList(res.data.sessions);
//     },
//     staleTime: 30_000,
//   });

//   const sessions = sessionsQuery.data ?? [];

//   const handleLogoutSession = (token: string) => {
//     showConfirmDialog({
//       title: 'Revoke Session',
//       message: 'Are you sure you want to sign out of this device?',
//       confirmLabel: 'Sign Out',
//       destructive: true,
//       onConfirm: () => {
//         void (async () => {
//           try {
//             setActionLoading(token);
//             const res = await authApi.logout(token);
//             if (!res.success) {
//               throw new Error(res.message || 'Failed to revoke session.');
//             }
//             queryClient.setQueryData<Session[]>(
//               queryKeys.auth.sessions,
//               (prev = []) => prev.filter((s) => s.token !== token),
//             );
//             showToast.success('Session Revoked', 'That device has been signed out.');
//           } catch (error: unknown) {
//             const msg =
//               error instanceof Error
//                 ? error.message
//                 : 'Failed to revoke session.';
//             appAlert('Error', msg);
//           } finally {
//             setActionLoading(null);
//           }
//         })();
//       },
//     });
//   };

//   const handleLogoutAll = () => {
//     showConfirmDialog({
//       title: 'Sign out of all other devices',
//       message:
//         'Are you sure you want to log out from ALL devices? You will need to log in again on those devices.',
//       confirmLabel: 'Sign Out All',
//       destructive: true,
//       onConfirm: () => {
//         void (async () => {
//           try {
//             setActionLoading('all');
//             await logoutAll();
//             router.replace('/login');
//           } catch (error: unknown) {
//             const msg =
//               error instanceof Error
//                 ? error.message
//                 : 'Failed to sign out all devices.';
//             appAlert('Error', msg);
//             setActionLoading(null);
//           }
//         })();
//       },
//     });
//   };

//   return (
//     <GlobalBackground>
//       <div className="min-h-screen w-full max-w-5xl mx-auto p-4 sm:p-6 space-y-6">
//         <div className="space-y-3">
//           <Button
//             variant="ghost"
//             size="sm"
//             onClick={() => router.back()}
//             leftIcon={<AppIcon name="arrow-left" size={18} />}
//           >
//             Back
//           </Button>

//           <div className="flex flex-wrap items-center justify-between gap-4">
//             <div className="space-y-1">
//               <div className="flex items-center gap-2.5">
//                 <Typography variant="h2" weight="bold" color="textPrimary">
//                   Account Security
//                 </Typography>
//                 <AppIcon
//                   name="shield-check"
//                   size={24}
//                   color="var(--token-semantic-colors-feedback-success)"
//                 />
//               </div>
//               <Typography variant="bodySm" color="textSecondary">
//                 Manage devices currently signed into your account.
//               </Typography>
//             </div>

//             <Button
//               variant="outline"
//               size="sm"
//               loading={sessionsQuery.isFetching}
//               onClick={() => void sessionsQuery.refetch()}
//               leftIcon={<AppIcon name="refresh-cw" size={16} />}
//             >
//               Refresh
//             </Button>
//           </div>
//         </div>

//         {sessionsQuery.isLoading ? (
//           <div className="space-y-4">
//             <Skeleton height={96} />
//             <Skeleton height={132} />
//             <Skeleton height={132} />
//           </div>
//         ) : sessionsQuery.isError ? (
//           <RetryErrorState
//             title="Could not load active sessions"
//             message={
//               sessionsQuery.error instanceof Error
//                 ? sessionsQuery.error.message
//                 : 'Please check your connection and try again.'
//             }
//             onRetry={() => void sessionsQuery.refetch()}
//           />
//         ) : (
//           <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
//             {/* Summary & Security Tips */}
//             <div className="lg:col-span-4 space-y-5">
//               <GlassCard padding="lg" className="space-y-4">
//                 <div className="grid grid-cols-3 gap-2 text-center">
//                   <div>
//                     <Typography variant="caption" color="textTertiary" weight="semibold">
//                       Status
//                     </Typography>
//                     <Typography variant="bodySm" color="success" weight="bold">
//                       Excellent
//                     </Typography>
//                   </div>
//                   <div
//                     className="border-x px-2"
//                     style={{ borderColor: 'var(--token-semantic-colors-border-default)' }}
//                   >
//                     <Typography variant="caption" color="textTertiary" weight="semibold">
//                       Devices
//                     </Typography>
//                     <Typography variant="bodySm" color="textPrimary" weight="bold">
//                       {sessions.length}
//                     </Typography>
//                   </div>
//                   <div>
//                     <Typography variant="caption" color="textTertiary" weight="semibold">
//                       Last Active
//                     </Typography>
//                     <Typography variant="bodySm" color="textPrimary" weight="bold">
//                       {sessions.length > 0
//                         ? getRelativeTime(sessions[0].lastActive)
//                         : '--'}
//                     </Typography>
//                   </div>
//                 </div>

//                 <div
//                   className="flex items-center justify-center gap-2 pt-3 border-t"
//                   style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
//                 >
//                   <AppIcon
//                     name="check-circle"
//                     size={16}
//                     color="var(--token-semantic-colors-feedback-success)"
//                   />
//                   <Typography variant="caption" color="textSecondary">
//                     No suspicious activity detected
//                   </Typography>
//                 </div>
//               </GlassCard>

//               <div className="space-y-2.5">
//                 <Typography variant="title" weight="bold" color="textPrimary">
//                   Security Tips
//                 </Typography>
//                 <GlassCard padding="lg" className="space-y-3">
//                   {[
//                     'Enable Two-Factor Authentication',
//                     'Review account activity regularly',
//                     'Never share OTPs',
//                     'Use strong passwords',
//                   ].map((tip) => (
//                     <div key={tip} className="flex items-center gap-2.5">
//                       <AppIcon
//                         name="check"
//                         size={16}
//                         color="var(--token-semantic-colors-feedback-success)"
//                       />
//                       <Typography variant="bodySm" color="textSecondary">
//                         {tip}
//                       </Typography>
//                     </div>
//                   ))}
//                 </GlassCard>
//               </div>
//             </div>

//             {/* Active Sessions List & Danger Zone */}
//             <div className="lg:col-span-8 space-y-6">
//               {sessions.length > 0 ? (
//                 <section className="space-y-3">
//                   <Typography variant="h3" weight="bold" color="textPrimary">
//                     Current Session
//                   </Typography>
//                   {(() => {
//                     const current = sessions[0];
//                     const parsed = parseDeviceString(current.device);
//                     return (
//                       <GlassCard
//                         padding="lg"
//                         className="space-y-4"
//                         style={{
//                           borderColor: 'var(--token-semantic-colors-feedback-success-border)',
//                         }}
//                       >
//                         <div className="flex items-center gap-3.5">
//                           <div
//                             className="inline-flex items-center justify-center rounded-xl p-3"
//                             style={{
//                               backgroundColor: 'var(--token-semantic-colors-feedback-success-background)',
//                               color: 'var(--token-semantic-colors-feedback-success)',
//                             }}
//                           >
//                             <AppIcon name={parsed.iconName} size={22} />
//                           </div>
//                           <div className="min-w-0 flex-1">
//                             <div className="flex flex-wrap items-center gap-2">
//                               <Typography variant="body" weight="bold" color="textPrimary">
//                                 {parsed.os}
//                               </Typography>
//                               <Badge variant="success" label="This Device" />
//                             </div>
//                             <Typography variant="caption" color="textSecondary">
//                               {parsed.browser}
//                             </Typography>
//                           </div>
//                         </div>

//                         <div className="flex flex-wrap gap-4 text-xs">
//                           <div className="flex items-center gap-1.5">
//                             <AppIcon
//                               name="map-pin"
//                               size={14}
//                               color="var(--token-semantic-colors-text-tertiary)"
//                             />
//                             <Typography variant="caption" color="textSecondary">
//                               {current.ip || 'Unknown IP'} • Unknown Location
//                             </Typography>
//                           </div>
//                           <div className="flex items-center gap-1.5">
//                             <AppIcon
//                               name="clock"
//                               size={14}
//                               color="var(--token-semantic-colors-text-tertiary)"
//                             />
//                             <Typography variant="caption" color="success" weight="semibold">
//                               Online Now
//                             </Typography>
//                           </div>
//                         </div>
//                       </GlassCard>
//                     );
//                   })()}
//                 </section>
//               ) : null}

//               <section className="space-y-3">
//                 <Typography variant="title" weight="bold" color="textPrimary">
//                   Other Sessions
//                 </Typography>

//                 {sessions.length <= 1 ? (
//                   <GlassCard padding="lg">
//                     <div className="flex flex-col items-center justify-center py-6 space-y-3 text-center">
//                       <AppIcon
//                         name="shield-check"
//                         size={40}
//                         color="var(--token-semantic-colors-feedback-success)"
//                       />
//                       <Typography variant="bodySm" weight="semibold" color="textSecondary" align="center">
//                         You&apos;re only signed in on this device.
//                       </Typography>
//                     </div>
//                   </GlassCard>
//                 ) : (
//                   <div className="space-y-3">
//                     {sessions.slice(1).map((session) => {
//                       const parsed = parseDeviceString(session.device);
//                       const isRevoking = actionLoading === session.token;
//                       return (
//                         <GlassCard key={session.token} padding="md" className="space-y-3">
//                           <div className="flex items-center justify-between gap-3">
//                             <div className="flex items-center gap-3 min-w-0">
//                               <div
//                                 className="inline-flex items-center justify-center rounded-xl p-2.5 shrink-0"
//                                 style={{
//                                   backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
//                                   color: 'var(--token-semantic-colors-text-secondary)',
//                                 }}
//                               >
//                                 <AppIcon name={parsed.iconName} size={20} />
//                               </div>
//                               <div className="min-w-0">
//                                 <Typography variant="bodySm" weight="bold" color="textPrimary" truncate>
//                                   {parsed.os}
//                                 </Typography>
//                                 <Typography variant="caption" color="textSecondary">
//                                   {parsed.browser}
//                                 </Typography>
//                               </div>
//                             </div>

//                             <Button
//                               variant="outline"
//                               size="sm"
//                               loading={isRevoking}
//                               onClick={() => handleLogoutSession(session.token)}
//                             >
//                               Sign Out
//                             </Button>
//                           </div>

//                           <div className="space-y-1 text-xs">
//                             <div className="flex items-center gap-1.5">
//                               <AppIcon
//                                 name="map-pin"
//                                 size={14}
//                                 color="var(--token-semantic-colors-text-tertiary)"
//                               />
//                               <Typography variant="caption" color="textSecondary">
//                                 {session.ip || 'Unknown IP'} • Unknown Location
//                               </Typography>
//                             </div>
//                             <div className="flex items-center gap-1.5">
//                               <AppIcon
//                                 name="clock"
//                                 size={14}
//                                 color="var(--token-semantic-colors-text-tertiary)"
//                               />
//                               <Typography variant="caption" color="textSecondary">
//                                 Last active: {getRelativeTime(session.lastActive)} ({formatExactDate(session.lastActive)})
//                               </Typography>
//                             </div>
//                           </div>
//                         </GlassCard>
//                       );
//                     })}
//                   </div>
//                 )}
//               </section>

//               {sessions.length > 1 ? (
//                 <GlassCard padding="lg" className="space-y-4">
//                   <div className="flex items-start gap-3">
//                     <AppIcon
//                       name="triangle-alert"
//                       size={22}
//                       className="shrink-0 mt-0.5"
//                       color="var(--token-semantic-colors-feedback-danger)"
//                     />
//                     <div className="space-y-1">
//                       <Typography variant="body" weight="bold" color="danger">
//                         Sign out of all other devices
//                       </Typography>
//                       <Typography variant="caption" color="textSecondary">
//                         Did you notice suspicious activity? Revoke access to all devices except this one safely.
//                       </Typography>
//                     </div>
//                   </div>
//                   <Button
//                     variant="danger"
//                     size="md"
//                     fullWidth
//                     loading={actionLoading === 'all'}
//                     onClick={handleLogoutAll}
//                   >
//                     Sign Out All
//                   </Button>
//                 </GlassCard>
//               ) : null}
//             </div>
//           </div>
//         )}
//       </div>
//     </GlobalBackground>
//   );
// }
