'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/features/auth/AuthContext';
import { useVendorDashboardSummary } from '@/hooks/useLocal';
import { getUserActiveMode } from '@/lib/roleHelpers';
import { AppIcon, type AppIconName } from './AppIcon';

interface BottomNavItem {
  key: string;
  label: string;
  icon: AppIconName;
  route: string;
  badge?: number;
}

export interface CustomBottomTabBarProps {
  unreadCount?: number;
  onMenuPress: () => void;
}

export function CustomBottomTabBar({
  unreadCount = 0,
  onMenuPress,
}: CustomBottomTabBarProps) {
  const pathname = usePathname();
  const { user } = useAuth();
  const activeMode = getUserActiveMode(user);
  const isBusiness = activeMode === 'vendor' || pathname.startsWith('/vendor');
  const { data: vendorDash } = useVendorDashboardSummary(isBusiness);

  const navItems: BottomNavItem[] = isBusiness
    ? [
        { key: 'vendor-home', label: 'Home', icon: 'home', route: '/vendor' },
        {
          key: 'vendor-bookings',
          label: 'Bookings',
          icon: 'calendar',
          route: '/vendor/bookings',
          badge: vendorDash?.pendingRequestsTotal || undefined,
        },
        { key: 'vendor-businesses', label: 'Listings', icon: 'store', route: '/vendor/businesses' },
        {
          key: 'vendor-inbox',
          label: 'Inbox',
          icon: 'mail',
          route: '/vendor/inbox',
          badge: vendorDash?.unreadMessages || undefined,
        },
        { key: 'vendor-account', label: 'Account', icon: 'user', route: '/vendor/account' },
      ]
    : [
        { key: 'dashboard', label: 'Home', icon: 'home', route: '/dashboard' },
        { key: 'trips', label: 'Trips', icon: 'plane', route: '/trips' },
        { key: 'expenses', label: 'Expenses', icon: 'receipt', route: '/expenses' },
        { key: 'finance', label: 'Finance', icon: 'wallet', route: '/finance' },
        {
          key: 'notifications',
          label: 'Alerts',
          icon: 'bell',
          route: '/notifications',
          badge: unreadCount,
        },
        { key: 'profile', label: 'Profile', icon: 'user', route: '/profile' },
      ];

  return (
    <nav
      aria-label="Mobile primary navigation"
      className="md:hidden fixed bottom-0 inset-x-0 glass-panel-prominent border-t flex items-center justify-around safe-pb safe-pl safe-pr"
      style={{
        zIndex: 'var(--token-semantic-z-index-overlay)',
        minHeight: 'var(--token-semantic-sizes-bottom-bar-height)',
        paddingInline: 'var(--token-primitive-spacing-1)',
        paddingTop: 'var(--token-primitive-spacing-1)',
        borderColor: 'var(--token-semantic-colors-border-default)',
      }}
    >
      <button
        type="button"
        onClick={onMenuPress}
        aria-label="Open full navigation menu"
        className="flex flex-col items-center justify-center rounded-xl cursor-pointer transition-colors shrink-0"
        style={{
          minHeight: 'var(--token-semantic-sizes-touch-target-min)',
          minWidth: 'var(--token-semantic-sizes-touch-target-min)',
          color: 'var(--token-semantic-colors-text-secondary)',
        }}
      >
        <AppIcon name="menu" size={18} />
        <span
          className="font-semibold mt-0.5"
          style={{ fontSize: 'var(--token-semantic-typography-2xs-size)' }}
        >
          Menu
        </span>
      </button>

      {navItems.map((item) => {
        const isActive =
          item.route === '/vendor'
            ? pathname === '/vendor'
            : pathname === item.route || pathname.startsWith(`${item.route}/`);

        return (
          <Link
            key={item.key}
            href={item.route}
            aria-current={isActive ? 'page' : undefined}
            className="flex flex-col items-center justify-center rounded-xl relative transition-colors min-w-0 flex-1"
            style={{
              minHeight: 'var(--token-semantic-sizes-touch-target-min)',
              paddingInline: 'var(--token-primitive-spacing-1)',
              backgroundColor: isActive
                ? 'var(--token-semantic-colors-interaction-primary-soft)'
                : 'transparent',
              color: isActive
                ? 'var(--token-semantic-colors-interaction-primary-default)'
                : 'var(--token-semantic-colors-text-secondary)',
              fontWeight: isActive
                ? 'var(--token-primitive-font-weight-bold)'
                : 'var(--token-primitive-font-weight-medium)',
            }}
          >
            <div className="relative flex items-center justify-center">
              <AppIcon name={item.icon} size={18} />
              {typeof item.badge === 'number' && item.badge > 0 ? (
                <span
                  aria-label={`${item.badge} unread`}
                  className="absolute -top-1.5 -right-2 rounded-full inline-flex items-center justify-center font-bold"
                  style={{
                    minWidth: 'var(--token-primitive-spacing-4)',
                    height: 'var(--token-primitive-spacing-4)',
                    paddingInline: 'var(--token-primitive-spacing-1)',
                    fontSize: 'var(--token-semantic-typography-2xs-size)',
                    backgroundColor: 'var(--token-semantic-colors-feedback-danger)',
                    color: 'var(--token-semantic-colors-text-inverse)',
                  }}
                >
                  {item.badge > 9 ? '9+' : item.badge}
                </span>
              ) : null}
            </div>
            <span
              className="truncate max-w-full mt-0.5"
              style={{ fontSize: 'var(--token-semantic-typography-2xs-size)' }}
            >
              {item.label}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

export default CustomBottomTabBar;
