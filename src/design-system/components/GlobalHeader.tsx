'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/features/auth/AuthContext';
import { useUnreadCount } from '@/hooks/useNotifications';
import { isAdminUser, getUserActiveMode } from '@/lib/roleHelpers';
import { AppIcon, type AppIconName } from './AppIcon';
import { Avatar } from './Primitives';
import { SyncStatusIndicator } from './SyncStatusIndicator';

interface RouteInfo {
  title: string;
  section?: string;
  icon: AppIconName;
}

const ROUTE_MAP: Record<string, RouteInfo> = {
  '/dashboard': { title: 'Dashboard', icon: 'grid' },
  '/trips': { title: 'Trips Portfolio', icon: 'plane', section: 'Travel' },
  '/expenses': { title: 'Expense Splits', icon: 'receipt', section: 'Finance' },
  '/finance/transactions': { title: 'Transactions', icon: 'banknote', section: 'Finance' },
  '/finance/timeline': { title: 'Timeline', icon: 'clock', section: 'Finance' },
  '/finance/add': { title: 'Log Expense', icon: 'plus-circle', section: 'Finance' },
  '/finance': { title: 'Regular Expenses', icon: 'wallet', section: 'Finance' },
  '/balances': { title: 'Balances', icon: 'check-circle', section: 'Finance' },
  '/settlements': { title: 'Settlements', icon: 'check-circle', section: 'Finance' },
  '/discover': { title: 'Explore Local', icon: 'compass', section: 'Travel' },
  '/bookings': { title: 'My Bookings', icon: 'calendar', section: 'Travel' },
  '/reservations': { title: 'Reservation Pass', icon: 'ticket', section: 'Travel' },
  '/requests': { title: 'Requests & Invites', icon: 'mail', section: 'Social' },
  '/community': { title: 'Community Plans', icon: 'layers', section: 'Explore' },
  '/friends': { title: 'Friends & Social', icon: 'users', section: 'Social' },
  '/achievements': { title: 'Achievements', icon: 'award', section: 'Social' },
  '/invitations': { title: 'Invitations & Requests', icon: 'mail', section: 'Social' },
  '/analytics': { title: 'Analytics', icon: 'bar-chart-2', section: 'Analytics' },
  '/insights': { title: 'Insights', icon: 'sparkles', section: 'Analytics' },
  '/reminders': { title: 'Reminders', icon: 'bell', section: 'Productivity' },
  '/appearance': { title: 'Appearance & Theme', icon: 'palette', section: 'Settings' },
  '/settings/integrations/mcp': { title: 'AI & MCP Access', icon: 'shield-check', section: 'Settings' },
  '/settings/privacy': { title: 'Privacy Preferences', icon: 'shield-check', section: 'Settings' },
  '/privacy': { title: 'Privacy & Security', icon: 'shield-check', section: 'Settings' },
  '/plans': { title: 'Plans & Billing', icon: 'credit-card', section: 'Settings' },
  '/profile': { title: 'Profile & Settings', icon: 'user' },
  '/notifications': { title: 'Notifications', icon: 'bell' },
  '/vendor/bookings': { title: 'Bookings', icon: 'calendar', section: 'Business' },
  '/vendor/businesses/create': { title: 'New Listing', icon: 'plus', section: 'Business' },
  '/vendor/businesses': { title: 'My Listings', icon: 'store', section: 'Business' },
  '/vendor/inbox': { title: 'Inbox & Leads', icon: 'mail', section: 'Business' },
  '/vendor/payouts': { title: 'Payouts & Tax', icon: 'credit-card', section: 'Business' },
  '/vendor/organization': { title: 'Organization', icon: 'award', section: 'Business' },
  '/vendor/support': { title: 'Partner Support', icon: 'help-circle', section: 'Business' },
  '/vendor/account': { title: 'Partner Account', icon: 'user', section: 'Business' },
  '/vendor': { title: 'Partner Hub', icon: 'store', section: 'Business' },
  '/admin/master': { title: 'Master Data', icon: 'layers', section: 'Platform' },
  '/admin/businesses': { title: 'Businesses & KYC', icon: 'building', section: 'Platform' },
  '/admin/vendors': { title: 'Vendor Partners', icon: 'store', section: 'Platform' },
  '/admin/campaigns': { title: 'Ad Campaigns', icon: 'tag', section: 'Platform' },
  '/admin/media': { title: 'Media Moderation', icon: 'image', section: 'Platform' },
  '/admin/bookings': { title: 'Booking Queue', icon: 'calendar', section: 'Platform' },
  '/admin/reservations': { title: 'Reservations', icon: 'ticket', section: 'Platform' },
  '/admin/payouts': { title: 'Payouts & KYC', icon: 'banknote', section: 'Platform' },
  '/admin/support': { title: 'Support Tickets', icon: 'help-circle', section: 'Platform' },
  '/admin/demand': { title: 'Demand Insights', icon: 'trending-up', section: 'Platform' },
  '/admin/reviews/reports': { title: 'Reported Reviews', icon: 'alert-circle', section: 'Platform' },
  '/admin/plans': { title: 'Plans & Entitlements', icon: 'credit-card', section: 'Platform' },
  '/admin/audit-logs': { title: 'Audit Logs', icon: 'file-text', section: 'Platform' },
  '/admin/api-docs': { title: 'API Documentation', icon: 'globe', section: 'Platform' },
  '/admin': { title: 'Admin Console', icon: 'shield-check', section: 'Platform' },
};

function getRouteInfo(pathname: string): RouteInfo {
  if (ROUTE_MAP[pathname]) return ROUTE_MAP[pathname];
  const sortedEntries = Object.entries(ROUTE_MAP).sort(
    ([a], [b]) => b.length - a.length,
  );
  for (const [key, info] of sortedEntries) {
    if (pathname.startsWith(`${key}/`)) return info;
  }
  return { title: 'Wakeru', icon: 'plane' };
}

export interface GlobalHeaderProps {
  onMenuPress: () => void;
  sidebarCollapsed?: boolean;
}

export function GlobalHeader({ onMenuPress }: GlobalHeaderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, isAuthenticated, hasVendorAccount, logout, switchActiveMode } = useAuth();
  const { data: unreadCount = 0 } = useUnreadCount();
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);
  const [portalSearch, setPortalSearch] = useState('');

  useEffect(() => {
    if (!userDropdownOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setUserDropdownOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [userDropdownOpen]);

  const routeInfo = getRouteInfo(pathname);
  const showAdmin = isAdminUser(user);
  const activeMode = getUserActiveMode(user);
  const isBusinessMode = activeMode === 'vendor' || pathname.startsWith('/vendor');
  const isVendorPortal = pathname.startsWith('/vendor');
  const displayName = user?.displayName || user?.name || user?.email || 'Traveler';

  return (
    <header
      className={`sticky top-0 w-full px-2 pt-3 safe-pt safe-pl safe-pr sm:px-4 sm:pt-4 ${
        isVendorPortal ? 'vendor-global-header' : ''
      }`}
      style={{
        zIndex: 'var(--token-semantic-z-index-dropdown)',
      }}
    >
      <div
        className={`glass-panel-prominent mx-auto flex min-w-0 items-center justify-between gap-2 rounded-[22px] border sm:gap-3 ${
          isVendorPortal ? 'vendor-global-header-panel' : ''
        }`}
        style={{
          maxWidth: 'var(--token-semantic-sizes-wide)',
          height: 'var(--token-semantic-sizes-header-height)',
          paddingInline: 'var(--token-primitive-spacing-3)',
          borderColor: 'var(--token-semantic-colors-border-subtle)',
          boxShadow: 'var(--token-semantic-shadows-raised)',
        }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onMenuPress}
            aria-label="Open navigation menu"
            className="md:hidden inline-flex items-center justify-center rounded-xl cursor-pointer"
            style={{
              minWidth: 'var(--token-semantic-sizes-touch-target-min)',
              minHeight: 'var(--token-semantic-sizes-touch-target-min)',
              color: 'var(--token-semantic-colors-text-secondary)',
            }}
          >
            <AppIcon name="menu" size={20} />
          </button>

          <div className="flex items-center gap-2 min-w-0">
            <div
              className="inline-flex items-center justify-center rounded-lg border shrink-0"
              style={{
                width: 'var(--token-semantic-sizes-control-xs)',
                height: 'var(--token-semantic-sizes-control-xs)',
                backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
                color: 'var(--token-semantic-colors-interaction-primary-default)',
                borderColor: 'var(--token-semantic-colors-border-subtle)',
              }}
            >
              <AppIcon name={routeInfo.icon} size={15} />
            </div>
            <div className="flex items-baseline gap-1.5 min-w-0">
              {routeInfo.section ? (
                <span
                  className="hidden sm:inline text-xs font-medium shrink-0"
                  style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                >
                  {routeInfo.section} /
                </span>
              ) : null}
              <h1
                className="text-sm sm:text-base font-extrabold tracking-tight truncate"
                style={{ color: 'var(--token-semantic-colors-text-primary)' }}
              >
                {routeInfo.title}
              </h1>
            </div>
          </div>
        </div>

        <div className="hidden lg:flex items-center gap-2.5">
          <SyncStatusIndicator />
          <span
            className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold"
            style={{
              borderColor: 'var(--token-semantic-colors-border-subtle)',
              backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
              color: 'var(--token-semantic-colors-text-secondary)',
            }}
          >
            <AppIcon
              name={isBusinessMode ? 'briefcase' : 'plane'}
              size={12}
              color="var(--token-semantic-colors-interaction-primary-default)"
            />
            <span>{isBusinessMode ? 'Business' : 'Traveler'}</span>
          </span>
        </div>

        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
          {isAuthenticated && !pathname.startsWith('/vendor') && !pathname.startsWith('/admin') ? (
            <button
              type="button"
              onClick={() => router.push('/expenses/create')}
              aria-label="Quick add expense"
              title="Add Expense"
              className="hidden sm:inline-flex items-center justify-center rounded-xl transition-colors cursor-pointer"
              style={{
                minWidth: 'var(--token-semantic-sizes-touch-target-min)',
                minHeight: 'var(--token-semantic-sizes-touch-target-min)',
                color: 'var(--token-semantic-colors-interaction-primary-default)',
              }}
            >
              <AppIcon name="plus" size={18} />
            </button>
          ) : null}
          {isVendorPortal ? (
            <form
              className="vendor-portal-search hidden xl:flex"
              onSubmit={(event) => {
                event.preventDefault();
                const query = portalSearch.trim();
                window.dispatchEvent(new CustomEvent<string>('vendor-search', { detail: query }));
                router.push(query ? `/vendor?search=${encodeURIComponent(query)}` : '/vendor');
              }}
            >
              <AppIcon name="search" size={15} />
              <input
                type="search"
                aria-label="Search partner listings"
                placeholder="Search dashboard"
                value={portalSearch}
                onChange={(event) => setPortalSearch(event.target.value)}
              />
            </form>
          ) : null}
          <Link
            href="/notifications"
            aria-label="Notifications"
            className="relative inline-flex items-center justify-center rounded-xl transition-colors"
            style={{
              minWidth: 'var(--token-semantic-sizes-touch-target-min)',
              minHeight: 'var(--token-semantic-sizes-touch-target-min)',
              color: 'var(--token-semantic-colors-text-secondary)',
            }}
          >
            <AppIcon name="bell" size={18} />
            {unreadCount > 0 ? (
              <span
                className="absolute top-1.5 right-1.5 rounded-full inline-flex items-center justify-center font-bold"
                style={{
                  minWidth: 'var(--token-primitive-spacing-4)',
                  height: 'var(--token-primitive-spacing-4)',
                  fontSize: 'var(--token-semantic-typography-2xs-size)',
                  backgroundColor: 'var(--token-semantic-colors-feedback-danger)',
                  color: 'var(--token-semantic-colors-text-inverse)',
                }}
              >
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            ) : null}
          </Link>

          {isAuthenticated ? (
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setUserDropdownOpen((o) => !o)}
                aria-expanded={userDropdownOpen}
                aria-label="Open account menu"
                className="inline-flex items-center justify-center rounded-full cursor-pointer"
                style={{
                  minWidth: 'var(--token-semantic-sizes-touch-target-min)',
                  minHeight: 'var(--token-semantic-sizes-touch-target-min)',
                }}
              >
                <Avatar url={user?.avatar} fallback={displayName} size="sm" />
              </button>

              {userDropdownOpen ? (
                <div
                  className="absolute right-0 mt-2 w-56 glass-panel-prominent py-2"
                  style={{
                    zIndex: 'var(--token-semantic-z-index-modal)',
                    borderRadius: 'var(--token-semantic-radii-card)',
                    boxShadow: 'var(--token-component-shadows-dropdown)',
                  }}
                  onMouseLeave={() => setUserDropdownOpen(false)}
                >
                  <div
                    className="px-4 py-2 border-b"
                    style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                  >
                    <p
                      className="text-xs font-bold truncate"
                      style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                    >
                      {displayName}
                    </p>
                    <p
                      className="text-xs truncate"
                      style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                    >
                      {user?.email}
                    </p>
                  </div>

                  {[
                    { href: '/profile', label: 'Profile & Settings', icon: 'user' as const },
                    { href: '/appearance', label: 'Appearance & Theme', icon: 'palette' as const },
                    { href: '/profile/sessions', label: 'Security & Sessions', icon: 'shield-check' as const },
                    { href: '/achievements', label: 'Achievements', icon: 'award' as const },
                    { href: '/vendor', label: 'Partner Portal', icon: 'store' as const },
                    ...(showAdmin
                      ? [{ href: '/admin', label: 'Admin Console', icon: 'shield-check' as const }]
                      : []),
                  ].map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setUserDropdownOpen(false)}
                      className="flex items-center gap-2 px-4 py-2 text-xs font-semibold transition-colors"
                      style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                    >
                      <AppIcon name={item.icon} size={14} />
                      <span>{item.label}</span>
                    </Link>
                  ))}

                  <div
                    className="border-t mt-1 pt-1"
                    style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                  >
                    {hasVendorAccount ? (
                      <button
                        type="button"
                        onClick={() => {
                          setUserDropdownOpen(false);
                          const nextMode = isBusinessMode ? 'customer' : 'vendor';
                          void switchActiveMode(nextMode).then(() =>
                            router.push(nextMode === 'vendor' ? '/vendor' : '/dashboard'),
                          );
                        }}
                        className="w-full text-left flex items-center gap-2 px-4 py-2 text-xs font-semibold cursor-pointer"
                        style={{ color: 'var(--token-semantic-colors-interaction-primary-default)' }}
                      >
                        <AppIcon name={isBusinessMode ? 'plane' : 'store'} size={14} />
                        <span>Switch to {isBusinessMode ? 'Traveler' : 'Business'}</span>
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => {
                        setUserDropdownOpen(false);
                        void logout().then(() => router.replace('/login'));
                      }}
                      className="w-full text-left flex items-center gap-2 px-4 py-2 text-xs font-bold cursor-pointer"
                      style={{ color: 'var(--token-semantic-colors-feedback-error-text)' }}
                    >
                      <AppIcon name="log-out" size={14} />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                href="/login"
                className="text-xs font-semibold px-3 py-1.5"
                style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
              >
                Log In
              </Link>
              <Link
                href="/register"
                className="text-xs font-semibold px-3.5 py-1.5 rounded-xl"
                style={{
                  backgroundColor: 'var(--token-semantic-colors-interaction-primary-default)',
                  color: 'var(--token-semantic-colors-interaction-on-primary)',
                }}
              >
                Sign Up
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

export default GlobalHeader;
