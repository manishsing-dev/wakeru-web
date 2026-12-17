'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/features/auth/AuthContext';
import { useUnreadCount } from '@/hooks/useNotifications';
import { usePendingInvitations } from '@/hooks/useInvitations';
import { useAdminJoinRequests } from '@/hooks/useJoinRequests';
import { usePlatformFlags } from '@/hooks/usePlatformFlags';
import { getUserActiveMode, isAdminUser } from '@/lib/roleHelpers';
import { PwaInstallButton } from '@/components/pwa/PwaSupport';
import { AppIcon, type AppIconName } from './AppIcon';
import { ModeSwitch } from './ModeSwitch';
import { Avatar } from './Primitives';

export interface NavItem {
  id: string;
  label: string;
  icon: AppIconName;
  route: string;
  match?: string[];
  badge?: number;
  tag?: 'new' | 'beta' | 'soon' | 'pro';
}

export interface NavSection {
  id: string;
  title: string;
  count: number;
  items: NavItem[];
  defaultOpen: boolean;
}

const TRAVELER_PRIMARY: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: 'grid', route: '/dashboard' },
  { id: 'trips', label: 'My Trips', icon: 'plane', route: '/trips', match: ['/trips'] },
  { id: 'expenses', label: 'Expenses', icon: 'receipt', route: '/expenses' },
  { id: 'finance', label: 'Regular Expenses', icon: 'wallet', route: '/finance' },
];

const BUSINESS_PRIMARY: NavItem[] = [
  { id: 'vendor-home', label: 'Business Hub', icon: 'home', route: '/vendor' },
  { id: 'vendor-bookings', label: 'Bookings', icon: 'calendar', route: '/vendor/bookings' },
  { id: 'vendor-businesses', label: 'My Listings', icon: 'store', route: '/vendor/businesses' },
  { id: 'vendor-inbox', label: 'Guest Inbox', icon: 'mail', route: '/vendor/inbox' },
  { id: 'vendor-payouts', label: 'Payouts', icon: 'banknote', route: '/vendor/payouts' },
  { id: 'vendor-support', label: 'Support', icon: 'help-circle', route: '/vendor/support' },
];

const TRAVELER_SECTIONS: NavSection[] = [
  {
    id: 'travel',
    title: 'Travel & Local',
    count: 4,
    defaultOpen: true,
    items: [
      { id: 'explore', label: 'Explore Local', icon: 'compass', route: '/discover' },
      { id: 'community', label: 'Community Plans', icon: 'layers', route: '/community' },
      { id: 'bookings', label: 'My Bookings', icon: 'calendar', route: '/bookings' },
      { id: 'reminders', label: 'Reminders', icon: 'bell', route: '/reminders' },
    ],
  },
  {
    id: 'finance',
    title: 'Finance',
    count: 2,
    defaultOpen: true,
    items: [
      { id: 'balances', label: 'Settlements', icon: 'check-circle', route: '/settlements' },
      { id: 'transactions', label: 'Transactions', icon: 'banknote', route: '/finance/transactions' },
    ],
  },
  {
    id: 'community',
    title: 'Social',
    count: 3,
    defaultOpen: true,
    items: [
      { id: 'friends', label: 'Friends', icon: 'users', route: '/friends' },
      {
        id: 'invites',
        label: 'Invitations & Requests',
        icon: 'mail',
        route: '/invitations',
        match: ['/invitations', '/requests'],
      },
      { id: 'achievements', label: 'Achievements', icon: 'award', route: '/achievements' },
    ],
  },
  {
    id: 'analytics',
    title: 'Analytics & Account',
    count: 5,
    defaultOpen: false,
    items: [
      { id: 'analytics', label: 'Analytics', icon: 'bar-chart-2', route: '/analytics' },
      { id: 'insights', label: 'Insights', icon: 'sparkles', route: '/insights', tag: 'pro' },
      { id: 'appearance', label: 'Appearance', icon: 'palette', route: '/appearance' },
      { id: 'plans', label: 'Plans & Billing', icon: 'tag', route: '/plans' },
      { id: 'mcp-access', label: 'AI & MCP Access', icon: 'sparkles', route: '/settings/integrations/mcp' },
      { id: 'privacy', label: 'Privacy & Security', icon: 'lock', route: '/privacy' },
    ],
  },
];

export interface AppSidebarProps {
  collapsed: boolean;
  onToggleCollapsed: () => void;
  mobileOnly?: boolean;
  mobileOpen?: boolean;
  onMobileClose?: () => void;
}

export function AppSidebar({
  collapsed,
  onToggleCollapsed,
  mobileOnly = false,
  mobileOpen = false,
  onMobileClose,
}: AppSidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, isAuthenticated, logout } = useAuth();
  const activeMode = getUserActiveMode(user);
  const { data: unreadCount = 0 } = useUnreadCount();
  const { data: pendingInvitations = [] } = usePendingInvitations();
  const { data: adminJoinRequests = [] } = useAdminJoinRequests();
  const pendingInvitesAndRequestsCount =
    pendingInvitations.filter((inv) => inv.status === 'pending').length +
    adminJoinRequests.length;
  const { marketplaceEnabled } = usePlatformFlags();
  const drawerRef = useRef<HTMLDialogElement>(null);
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);

  const [moreOpen, setMoreOpen] = useState(false);
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    travel: true,
    finance: true,
    community: false,
    analytics: false,
  });

  useEffect(() => {
    const dlg = drawerRef.current;
    if (!dlg) return;
    if (mobileOpen && !dlg.open) {
      dlg.showModal();
    } else if (!mobileOpen && dlg.open) {
      dlg.close();
    }
  }, [mobileOpen]);

  const isBusinessMode = activeMode === 'vendor' || pathname.startsWith('/vendor');
  const showAdmin = isAdminUser(user);
  const primaryItems = isBusinessMode ? BUSINESS_PRIMARY : TRAVELER_PRIMARY;

  const visibleSections = isBusinessMode
    ? []
    : TRAVELER_SECTIONS.filter(
        (sec) => sec.id !== 'travel' || marketplaceEnabled,
      );

  const hasSecondaryDestinations =
    visibleSections.length > 0 || showAdmin || Boolean(user);

  const showCollapsedMore = collapsed && hasSecondaryDestinations;

  useEffect(() => {
    if (!collapsed || !moreOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setMoreOpen(false);
        moreButtonRef.current?.focus();
      }
    };

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (
        target &&
        !moreMenuRef.current?.contains(target) &&
        !moreButtonRef.current?.contains(target)
      ) {
        setMoreOpen(false);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [collapsed, moreOpen]);

  const toggleSection = (sectionId: string) => {
    setOpenSections((prev) => ({ ...prev, [sectionId]: !prev[sectionId] }));
  };

  const allVisibleRoutes = [
    ...primaryItems.map((i) => i.route),
    ...visibleSections.flatMap((s) => s.items.map((i) => i.route)),
  ];

  const isItemActive = (item: NavItem): boolean => {
    if (item.route === '/vendor') return pathname === '/vendor';
    if (pathname === item.route) return true;
    if (item.route !== '/' && pathname.startsWith(`${item.route}/`)) {
      // Do not mark a parent route active when a dedicated sibling nav item owns a more specific match
      const hasMoreSpecificRoute = allVisibleRoutes.some(
        (route) =>
          route !== item.route &&
          route.length > item.route.length &&
          route.startsWith(`${item.route}/`) &&
          (pathname === route || pathname.startsWith(`${route}/`)),
      );
      return !hasMoreSpecificRoute;
    }
    if (item.match) return item.match.some((m) => pathname.startsWith(m));
    return false;
  };

  const userName = user?.displayName || user?.name || 'Traveler';

  const renderSectionLink = (item: NavItem, asMenuItem = false) => {
    const active = isItemActive(item);
    const sectionBadge =
      item.id === 'invites' ? pendingInvitesAndRequestsCount : item.badge;
    return (
      <Link
        key={item.id}
        href={item.route}
        role={asMenuItem ? 'menuitem' : undefined}
        onClick={() => {
          setMoreOpen(false);
          onMobileClose?.();
        }}
        aria-current={active ? 'page' : undefined}
        className={`flex items-center rounded-lg text-xs font-semibold transition-colors ${
          active ? '' : 'hover:bg-[var(--token-semantic-colors-surface-sunken)]'
        }`}
        style={{
          minHeight: asMenuItem
            ? 'var(--token-semantic-sizes-control-sm)'
            : 'var(--token-semantic-sizes-control-md)',
          paddingInline: 'var(--token-primitive-spacing-3)',
          gap: 'var(--token-primitive-spacing-2-5)',
          backgroundColor: active
            ? 'var(--token-semantic-colors-interaction-primary-soft)'
            : 'transparent',
          color: active
            ? 'var(--token-semantic-colors-interaction-primary-default)'
            : 'var(--token-semantic-colors-text-primary)',
        }}
      >
        <AppIcon name={item.icon} size={16} />
        <span className="truncate flex-1">{item.label}</span>
        {sectionBadge && sectionBadge > 0 ? (
          <span
            className="rounded-full px-1.5 py-0.5 text-[10px] font-bold"
            style={{
              backgroundColor:
                'var(--token-semantic-colors-interaction-primary-soft)',
              color:
                'var(--token-semantic-colors-interaction-primary-default)',
            }}
          >
            {sectionBadge}
          </span>
        ) : null}
        {item.tag ? (
          <span
            className="uppercase font-bold rounded-full px-1.5"
            style={{
              fontSize: 'var(--token-semantic-typography-2xs-size)',
              color: 'var(--token-semantic-colors-interaction-primary-default)',
            }}
          >
            {item.tag}
          </span>
        ) : null}
      </Link>
    );
  };

  const renderSidebarBody = (isMobileDrawer: boolean) => {
    const showLabels = isMobileDrawer || !collapsed;

    return (
      <div
        className="h-full flex flex-col justify-between select-none overflow-x-hidden"
        style={{ padding: 'var(--token-primitive-spacing-3)' }}
      >
        {/* Brand Header */}
        <div
          className="flex items-center justify-between border-b"
          style={{
            padding: 'var(--token-primitive-spacing-2)',
            marginBottom: 'var(--token-primitive-spacing-2)',
            borderColor: 'var(--token-semantic-colors-border-default)',
          }}
        >
          <Link
            href={isBusinessMode ? '/vendor' : '/dashboard'}
            onClick={onMobileClose}
            className="flex items-center min-w-0 overflow-hidden"
            style={{ gap: 'var(--token-primitive-spacing-2-5)' }}
          >
            <div
              className="flex items-center justify-center font-black shrink-0"
              style={{
                width: 'var(--token-semantic-sizes-avatar-sm)',
                height: 'var(--token-semantic-sizes-avatar-sm)',
                borderRadius: 'var(--token-semantic-radii-control)',
                backgroundColor: 'var(--token-semantic-colors-interaction-primary-default)',
                color: 'var(--token-semantic-colors-interaction-on-primary)',
              }}
            >
              <AppIcon name="plane" size={16} />
            </div>
            {showLabels ? (
              <div className="flex flex-col min-w-0">
                <span
                  className="font-extrabold text-base leading-none tracking-tight"
                  style={{
                    fontFamily: 'var(--token-semantic-typography-display-family)',
                    color: 'var(--token-semantic-colors-text-primary)',
                  }}
                >
                  Wakeru
                </span>
                <span
                  className="uppercase mt-0.5 font-semibold"
                  style={{
                    fontSize: 'var(--token-semantic-typography-2xs-size)',
                    color: 'var(--token-semantic-colors-text-secondary)',
                  }}
                >
                  {isBusinessMode ? 'Partner Hub' : 'Travel & Expense'}
                </span>
              </div>
            ) : null}
          </Link>

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={onMobileClose}
              aria-label="Close navigation menu"
              className="inline-flex items-center justify-center rounded-lg cursor-pointer transition-colors hover:bg-[var(--token-semantic-colors-surface-sunken)]"
              style={{
                minWidth: 'var(--token-semantic-sizes-touch-target-min)',
                minHeight: 'var(--token-semantic-sizes-touch-target-min)',
                color: 'var(--token-semantic-colors-text-primary)',
              }}
            >
              <AppIcon name="x" size={18} />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setMoreOpen(false);
                onToggleCollapsed();
              }}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="hidden md:inline-flex items-center justify-center rounded-lg cursor-pointer transition-colors hover:bg-[var(--token-semantic-colors-surface-sunken)]"
              style={{
                minWidth: 'var(--token-semantic-sizes-control-sm)',
                minHeight: 'var(--token-semantic-sizes-control-sm)',
                color: 'var(--token-semantic-colors-text-primary)',
              }}
            >
              <AppIcon name={collapsed ? 'chevron-right' : 'chevron-left'} size={16} />
            </button>
          )}
        </div>

        {showLabels ? (
          <div style={{ marginBottom: 'var(--token-primitive-spacing-3)' }}>
            <ModeSwitch compact stretch className="w-full" />
          </div>
        ) : null}

        {/* Navigation Links */}
        <nav
          aria-label="Sidebar navigation"
          className="flex-1 overflow-x-hidden scrollbar-none app-scroll-region"
          style={{ display: 'flex', flexDirection: 'column', gap: 'var(--token-primitive-spacing-4)' }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--token-primitive-spacing-1)' }}>
            {primaryItems.map((item) => {
              const active = isItemActive(item);
              const badgeCount = item.id === 'notifications' ? unreadCount : item.badge;
              return (
                <Link
                  key={item.id}
                  href={item.route}
                  onClick={() => {
                    setMoreOpen(false);
                    onMobileClose?.();
                  }}
                  aria-label={item.label}
                  aria-current={active ? 'page' : undefined}
                  title={!showLabels ? item.label : undefined}
                  className={`flex items-center rounded-xl text-xs font-semibold transition-colors ${
                    !showLabels ? 'justify-center' : ''
                  } ${
                    active ? '' : 'hover:bg-[var(--token-semantic-colors-surface-sunken)]'
                  }`}
                  style={{
                    minHeight: 'var(--token-semantic-sizes-touch-target-min)',
                    paddingInline: showLabels ? 'var(--token-primitive-spacing-3)' : '0px',
                    gap: 'var(--token-primitive-spacing-3)',
                    backgroundColor: active
                      ? 'var(--token-semantic-colors-interaction-primary-soft)'
                      : 'transparent',
                    color: active
                      ? 'var(--token-semantic-colors-interaction-primary-default)'
                      : 'var(--token-semantic-colors-text-primary)',
                    borderWidth: 'var(--token-semantic-borders-default)',
                    borderStyle: 'solid',
                    borderColor: active
                      ? 'var(--token-semantic-colors-border-strong)'
                      : 'transparent',
                  }}
                >
                  <AppIcon name={item.icon} size={18} />
                  {showLabels ? <span className="truncate flex-1">{item.label}</span> : null}
                  {showLabels && badgeCount && badgeCount > 0 ? (
                    <span
                      className="rounded-full px-1.5 py-0.5 text-xs font-bold"
                      style={{
                        backgroundColor: 'var(--token-semantic-colors-feedback-danger)',
                        color: 'var(--token-semantic-colors-text-inverse)',
                      }}
                    >
                      {badgeCount}
                    </span>
                  ) : null}
                </Link>
              );
            })}
            {!showLabels && showCollapsedMore ? (
              (() => {
                const isSecondaryRouteActive =
                  visibleSections.some((sec) => sec.items.some((item) => isItemActive(item))) ||
                  (showAdmin && pathname.startsWith('/admin'));
                return (
                  <button
                    ref={moreButtonRef}
                    type="button"
                    aria-label="More destinations"
                    title="More"
                    aria-haspopup="menu"
                    aria-expanded={moreOpen}
                    aria-controls="collapsed-sidebar-more-menu"
                    onClick={() => setMoreOpen((prev) => !prev)}
                    className={`relative flex items-center justify-center rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                      moreOpen || isSecondaryRouteActive
                        ? ''
                        : 'hover:bg-[var(--token-semantic-colors-surface-sunken)]'
                    }`}
                    style={{
                      minHeight: 'var(--token-semantic-sizes-touch-target-min)',
                      backgroundColor:
                        moreOpen || isSecondaryRouteActive
                          ? 'var(--token-semantic-colors-interaction-primary-soft)'
                          : 'transparent',
                      color:
                        moreOpen || isSecondaryRouteActive
                          ? 'var(--token-semantic-colors-interaction-primary-default)'
                          : 'var(--token-semantic-colors-text-primary)',
                      borderWidth: 'var(--token-semantic-borders-default)',
                      borderStyle: 'solid',
                      borderColor:
                        moreOpen || isSecondaryRouteActive
                          ? 'var(--token-semantic-colors-border-strong)'
                          : 'transparent',
                    }}
                  >
                    <AppIcon name="more-horizontal" size={18} />
                    {pendingInvitesAndRequestsCount > 0 ? (
                      <span
                        aria-hidden="true"
                        className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full"
                        style={{
                          backgroundColor:
                            'var(--token-semantic-colors-interaction-primary-default)',
                        }}
                      />
                    ) : null}
                  </button>
                );
              })()
            ) : null}
          </div>

          {showLabels &&
            visibleSections.map((section) => {
              const isOpen = openSections[section.id] ?? section.defaultOpen;
              return (
                <div key={section.id} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--token-primitive-spacing-1)' }}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => toggleSection(section.id)}
                    className="flex items-center justify-between px-2 py-1 text-left uppercase font-bold cursor-pointer"
                    style={{
                      fontSize: 'var(--token-semantic-typography-2xs-size)',
                      letterSpacing: 'var(--token-primitive-letter-spacing-label)',
                      color: 'var(--token-semantic-colors-text-primary)',
                      opacity: 0.72,
                    }}
                  >
                    <span>{section.title}</span>
                    <AppIcon name={isOpen ? 'chevron-down' : 'chevron-right'} size={13} />
                  </button>

                  {isOpen ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--token-primitive-spacing-0-5)' }}>
                      {section.items.map((item) => renderSectionLink(item, false))}
                    </div>
                  ) : null}
                </div>
              );
            })}

          {showLabels && showAdmin ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--token-primitive-spacing-1)' }}>
              <Link
                href="/admin"
                onClick={onMobileClose}
                className="flex items-center rounded-lg text-xs font-semibold transition-colors hover:bg-[var(--token-semantic-colors-surface-sunken)]"
                style={{
                  minHeight: 'var(--token-semantic-sizes-control-md)',
                  paddingInline: 'var(--token-primitive-spacing-3)',
                  gap: 'var(--token-primitive-spacing-2-5)',
                  color: 'var(--token-semantic-colors-text-primary)',
                }}
              >
                <AppIcon name="shield-check" size={16} />
                <span>Admin Console</span>
              </Link>
            </div>
          ) : null}
        </nav>

        {/* Bottom User Card */}
        <div
          className="border-t pt-3 mt-2 space-y-2"
          style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
        >
          {showLabels ? <PwaInstallButton className="w-full" /> : null}
          {isAuthenticated ? (
            <div
              className="flex items-center justify-between rounded-xl border p-2"
              style={{
                gap: 'var(--token-primitive-spacing-2)',
                backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                borderColor: 'var(--token-semantic-colors-border-subtle)',
              }}
            >
              <Link
                href="/profile"
                onClick={onMobileClose}
                className="flex items-center min-w-0 flex-1"
                style={{ gap: 'var(--token-primitive-spacing-2-5)' }}
              >
                <Avatar url={user?.avatar} fallback={userName} size="sm" />
                {showLabels ? (
                  <div className="min-w-0 flex-1">
                    <p
                      className="text-xs font-bold truncate"
                      style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                    >
                      {userName}
                    </p>
                    <p
                      className="truncate"
                      style={{
                        fontSize: 'var(--token-semantic-typography-2xs-size)',
                        color: 'var(--token-semantic-colors-text-secondary)',
                      }}
                    >
                      {user?.email}
                    </p>
                  </div>
                ) : null}
              </Link>

              {showLabels ? (
                <button
                  type="button"
                  onClick={() => {
                    void logout().then(() => router.replace('/login'));
                  }}
                  aria-label="Sign out"
                  title="Sign out"
                  className="inline-flex items-center justify-center rounded-lg cursor-pointer shrink-0"
                  style={{
                    minWidth: 'var(--token-semantic-sizes-control-sm)',
                    minHeight: 'var(--token-semantic-sizes-control-sm)',
                    color: 'var(--token-semantic-colors-feedback-error-text)',
                  }}
                >
                  <AppIcon name="log-out" size={16} />
                </button>
              ) : null}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--token-primitive-spacing-1-5)' }}>
              <Link
                href="/login"
                onClick={onMobileClose}
                className="flex items-center justify-center rounded-xl text-xs font-bold border"
                style={{
                  minHeight: 'var(--token-semantic-sizes-control-md)',
                  borderColor: 'var(--token-semantic-colors-border-strong)',
                  color: 'var(--token-semantic-colors-text-primary)',
                }}
              >
                Log In
              </Link>
              {showLabels ? (
                <Link
                  href="/register"
                  onClick={onMobileClose}
                  className="flex items-center justify-center rounded-xl text-xs font-bold"
                  style={{
                    minHeight: 'var(--token-semantic-sizes-control-md)',
                    backgroundColor: 'var(--token-semantic-colors-interaction-primary-default)',
                    color: 'var(--token-semantic-colors-interaction-on-primary)',
                  }}
                >
                  Sign Up
                </Link>
              ) : null}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      <aside
        className={
          mobileOnly
            ? 'hidden'
            : 'hidden md:block fixed top-3 left-3 bottom-3 overflow-hidden transition-all'
        }
        style={{
          zIndex: 'var(--token-semantic-z-index-overlay)',
          borderRadius: 'var(--token-semantic-radii-card)',
          border: 'var(--token-semantic-borders-default) solid var(--token-semantic-colors-border-default)',
          backgroundColor: 'var(--token-semantic-colors-surface-raised)',
          boxShadow: 'var(--token-semantic-shadows-raised)',
          transitionDuration: 'var(--token-semantic-motion-duration-normal)',
          width: collapsed
            ? 'var(--token-semantic-sizes-sidebar-collapsed)'
            : 'var(--token-semantic-sizes-sidebar-expanded)',
        }}
      >
        {renderSidebarBody(false)}
      </aside>

      {!mobileOnly && showCollapsedMore && moreOpen ? (
        <div
          id="collapsed-sidebar-more-menu"
          ref={moreMenuRef}
          role="menu"
          aria-label="More navigation destinations"
          className="hidden md:flex flex-col fixed top-3 max-h-[calc(100dvh-1.5rem)] w-64 overflow-y-auto app-scroll-region p-2.5"
          style={{
            left: 'calc(var(--token-semantic-sizes-sidebar-collapsed) + 1.25rem)',
            zIndex: 'calc(var(--token-semantic-z-index-overlay) + 2)',
            borderRadius: 'var(--token-semantic-radii-card)',
            border:
              'var(--token-semantic-borders-default) solid var(--token-semantic-colors-border-default)',
            backgroundColor: 'var(--token-semantic-colors-surface-raised)',
            boxShadow: 'var(--token-semantic-shadows-raised)',
            gap: 'var(--token-primitive-spacing-1-5)',
          }}
        >
          <div
            className="flex items-center justify-between border-b pb-2"
            style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
          >
            <span
              className="text-xs font-extrabold uppercase tracking-wider"
              style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
            >
              More Destinations
            </span>
            <button
              type="button"
              onClick={() => {
                setMoreOpen(false);
                moreButtonRef.current?.focus();
              }}
              aria-label="Close more destinations"
              className="inline-flex h-6 w-6 items-center justify-center rounded-md cursor-pointer transition-colors hover:bg-[var(--token-semantic-colors-surface-sunken)]"
              style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
            >
              <AppIcon name="x" size={14} />
            </button>
          </div>

          <ModeSwitch compact stretch className="w-full" />

          {visibleSections.map((section) => (
            <div
              key={section.id}
              role="group"
              aria-label={section.title}
              style={{ display: 'flex', flexDirection: 'column', gap: 'var(--token-primitive-spacing-1)' }}
            >
              <p
                className="px-2 pt-1 text-[10px] font-bold uppercase"
                style={{
                  letterSpacing: 'var(--token-primitive-letter-spacing-label)',
                  color: 'var(--token-semantic-colors-text-secondary)',
                }}
              >
                {section.title}
              </p>
              {section.items.map((item) => renderSectionLink(item, true))}
            </div>
          ))}

          {showAdmin ? (
            <div
              role="group"
              aria-label="Administration"
              style={{ display: 'flex', flexDirection: 'column', gap: 'var(--token-primitive-spacing-1)' }}
            >
              <p
                className="px-2 pt-1 text-[10px] font-bold uppercase"
                style={{
                  letterSpacing: 'var(--token-primitive-letter-spacing-label)',
                  color: 'var(--token-semantic-colors-text-secondary)',
                }}
              >
                Administration
              </p>
              <Link
                href="/admin"
                role="menuitem"
                onClick={() => setMoreOpen(false)}
                aria-current={pathname.startsWith('/admin') ? 'page' : undefined}
                className="flex items-center rounded-lg text-xs font-semibold transition-colors hover:bg-[var(--token-semantic-colors-surface-sunken)]"
                style={{
                  minHeight: 'var(--token-semantic-sizes-control-md)',
                  paddingInline: 'var(--token-primitive-spacing-3)',
                  gap: 'var(--token-primitive-spacing-2-5)',
                  backgroundColor: pathname.startsWith('/admin')
                    ? 'var(--token-semantic-colors-interaction-primary-soft)'
                    : 'transparent',
                  color: pathname.startsWith('/admin')
                    ? 'var(--token-semantic-colors-interaction-primary-default)'
                    : 'var(--token-semantic-colors-text-primary)',
                }}
              >
                <AppIcon name="shield-check" size={16} />
                <span>Admin Console</span>
              </Link>
            </div>
          ) : null}
        </div>
      ) : null}

      <dialog
        ref={drawerRef}
        closedby="any"
        aria-label="Mobile navigation drawer"
        onCancel={() => onMobileClose?.()}
        onClose={() => {
          if (mobileOpen) onMobileClose?.();
        }}
        className="md:hidden fixed m-0 p-0 safe-pt safe-pb open:flex open:flex-col"
        style={{
          insetBlock: 'var(--token-primitive-spacing-3)',
          insetInlineStart: 'var(--token-primitive-spacing-3)',
          insetInlineEnd: 'auto',
          width: 'min(18rem, calc(100vw - var(--token-primitive-spacing-6)))',
          maxWidth: 'none',
          maxHeight: 'none',
          height: 'auto',
          border: 'var(--token-semantic-borders-default) solid var(--token-semantic-colors-border-subtle)',
          borderRadius: 'var(--token-semantic-radii-card)',
          backgroundColor: 'var(--token-semantic-colors-surface-raised)',
          boxShadow: 'var(--token-semantic-shadows-trip-card)',
          overscrollBehavior: 'contain',
        }}
      >
        {renderSidebarBody(true)}
      </dialog>
    </>
  );
}

export default AppSidebar;
