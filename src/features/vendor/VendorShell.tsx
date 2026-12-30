'use client';

import React, { useId, useState } from 'react';
import Link from 'next/link';
import { WakeruBrandMark } from '@/components/common/WakeruBrandMark';
import { usePathname, useRouter } from 'next/navigation';
import { RoleGuard } from '@/features/auth/RoleGuard';
import { useAuth } from '@/features/auth/AuthContext';
import type { RegionCode } from '@/api/client';
import { PwaInstallButton } from '@/components/pwa/PwaSupport';
import { AppIcon, type AppIconName } from '@/design-system/components/AppIcon';
import { GlobalHeader } from '@/design-system/components/GlobalHeader';
import { Modal } from '@/design-system/components/Modal';
import { showToast } from '@/stores/toast.store';
import { useTheme } from '@/features/appearance/ThemeProvider';

const REGIONS: RegionCode[] = ['IN', 'US', 'EU', 'SEA'];

interface VendorNavLink {
  href: string;
  label: string;
  shortLabel: string;
  icon: AppIconName;
}

const VENDOR_NAV_LINKS: VendorNavLink[] = [
  { href: '/vendor', label: 'Vendor Hub', shortLabel: 'Hub', icon: 'briefcase' },
  { href: '/vendor/bookings', label: 'Bookings', shortLabel: 'Bookings', icon: 'calendar' },
  { href: '/vendor/businesses', label: 'My Listings', shortLabel: 'Listings', icon: 'store' },
  { href: '/vendor/inbox', label: 'Inbox & Leads', shortLabel: 'Inbox', icon: 'mail' },
  { href: '/vendor/businesses/create', label: 'New Listing', shortLabel: 'Add', icon: 'plus' },
  { href: '/vendor/payouts', label: 'Payouts & Tax', shortLabel: 'Payouts', icon: 'credit-card' },
  { href: '/vendor/organization', label: 'Organization', shortLabel: 'Org', icon: 'award' },
  { href: '/vendor/support', label: 'Support', shortLabel: 'Support', icon: 'help-circle' },
  { href: '/vendor/account', label: 'Account', shortLabel: 'Account', icon: 'user' },
];

const MOBILE_PRIMARY_LINKS = VENDOR_NAV_LINKS.slice(0, 4);

function isLinkActive(pathname: string, href: string): boolean {
  if (href === '/vendor') return pathname === '/vendor';
  if (href === '/vendor/businesses' && pathname.startsWith('/vendor/businesses/create')) {
    return false;
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function VendorShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, vendor, regionCode, setRegionCode, logout, switchActiveMode } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const regionSelectId = useId();
  const mobileRegionSelectId = useId();
  const [switchingToTraveler, setSwitchingToTraveler] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const openTravelerMode = async () => {
    if (switchingToTraveler) return;
    setSwitchingToTraveler(true);
    setMobileMenuOpen(false);
    try {
      await switchActiveMode('customer');
      router.push('/dashboard');
    } catch (error) {
      showToast.error(
        'Could not switch modes',
        error instanceof Error ? error.message : 'Please try again.',
      );
    } finally {
      setSwitchingToTraveler(false);
    }
  };

  const displayName = String(user?.displayName || user?.email || 'Partner');
  const initials =
    displayName
      .split(/\s+/)
      .slice(0, 2)
      .map((p: string) => p[0]?.toUpperCase() || '')
      .join('') || 'VP';

  const isOnboardingRoute = pathname === '/vendor/onboarding';

  return (
    <RoleGuard
      allowedRoles={
        isOnboardingRoute ? ['TRAVELER', 'VENDOR', 'ADMIN'] : ['VENDOR', 'ADMIN']
      }
      portalName="Vendor Partner Portal"
    >
      <div
        data-shell="business"
        data-density="compact"
        data-vendor-theme={isDark ? 'dark' : 'light'}
        className="vendor-portal-theme flex min-h-dvh flex-col md:flex-row"
      >
          <aside
            className="vendor-sidebar hidden min-h-0 shrink-0 flex-col overflow-hidden border-r md:sticky md:flex"
            style={{
              width: sidebarCollapsed
                ? 'var(--token-semantic-sizes-sidebar-collapsed)'
                : 'var(--token-semantic-sizes-sidebar-expanded)',
              height: '100dvh',
              top: 0,
              borderColor: 'var(--token-semantic-colors-border-subtle)',
              backgroundColor: 'var(--token-semantic-colors-surface-raised)',
              transitionProperty: 'width',
              transitionDuration: 'var(--token-semantic-motion-duration-normal)',
            }}
          >
            <div
              className="border-b"
              style={{
                padding: 'var(--token-primitive-spacing-3)',
                borderColor: 'var(--token-semantic-colors-border-subtle)',
              }}
            >
              <div
                className="flex items-center justify-between"
                style={{ gap: 'var(--token-primitive-spacing-1-5)' }}
              >
                {!sidebarCollapsed ? (
                  <Link
                    href="/vendor"
                    className="inline-flex min-w-0 flex-1 items-center font-bold"
                    style={{
                      minHeight: 'var(--token-semantic-sizes-touch-target-min)',
                      gap: 'var(--token-primitive-spacing-2)',
                      fontSize: 'var(--token-semantic-typography-label-size)',
                      color: 'var(--token-semantic-colors-interaction-primary-default)',
                    }}
                  >
                    <WakeruBrandMark size={30} />
                    <span className="truncate">Wakeru Partner Portal</span>
                  </Link>
                ) : null}
                <button
                  type="button"
                  onClick={() => setSidebarCollapsed((c) => !c)}
                  aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                  title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                  className="mx-auto inline-flex shrink-0 items-center justify-center rounded-lg border cursor-pointer hover:bg-surface-muted"
                  style={{
                    width: 'var(--token-semantic-sizes-touch-target-min)',
                    height: 'var(--token-semantic-sizes-touch-target-min)',
                    borderColor: 'var(--token-semantic-colors-border-default)',
                    color: 'var(--token-semantic-colors-text-secondary)',
                  }}
                >
                  <AppIcon name={sidebarCollapsed ? 'chevron-right' : 'chevron-left'} size={16} />
                </button>
              </div>

              {!sidebarCollapsed ? (
                <div className="mt-2">
                  <label htmlFor={regionSelectId} className="sr-only">
                    Operating Region
                  </label>
                  <select
                    id={regionSelectId}
                    value={regionCode}
                    onChange={async (e) => {
                      await setRegionCode(e.target.value as RegionCode);
                      router.refresh();
                    }}
                    className="w-full rounded-lg border px-2.5 font-semibold"
                    style={{
                      minHeight: 'var(--token-semantic-sizes-touch-target-min)',
                      fontSize: 'var(--token-semantic-typography-caption-size)',
                      borderColor: 'var(--token-semantic-colors-border-default)',
                      backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                      color: 'var(--token-semantic-colors-text-primary)',
                    }}
                  >
                    {REGIONS.map((r) => (
                      <option key={r} value={r}>
                        {r} Region
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
            </div>

            <nav
              aria-label="Vendor portal navigation"
              className="app-scroll-region min-h-0 flex-1 space-y-1"
              style={{ padding: 'var(--token-primitive-spacing-2)' }}
            >
              {VENDOR_NAV_LINKS.map((link) => {
                const active = isLinkActive(pathname, link.href);
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    aria-current={active ? 'page' : undefined}
                    title={sidebarCollapsed ? link.label : undefined}
                    className={`relative flex items-center rounded-xl font-semibold transition-colors ${
                      sidebarCollapsed ? 'justify-center' : ''
                    } ${link.href === '/vendor/businesses/create' ? 'vendor-new-listing' : ''}`}
                    style={{
                      minHeight: 'var(--token-semantic-sizes-touch-target-min)',
                      paddingInline: sidebarCollapsed
                        ? 'var(--token-primitive-spacing-2)'
                        : 'var(--token-primitive-spacing-3)',
                      gap: 'var(--token-primitive-spacing-2)',
                      fontSize: 'var(--token-semantic-typography-caption-size)',
                      backgroundColor: active
                        ? 'var(--token-semantic-colors-business-accent-soft, var(--token-semantic-colors-interaction-primary-soft))'
                        : 'var(--token-semantic-colors-surface-raised)',
                      color: active
                        ? 'var(--token-semantic-colors-business-accent)'
                        : 'var(--token-semantic-colors-text-secondary)',
                    }}
                  >
                    {active && !sidebarCollapsed ? (
                      <span
                        aria-hidden="true"
                        className="absolute inset-y-2 left-0 rounded-r bg-primary"
                        style={{ width: 'var(--token-semantic-borders-strong)' }}
                      />
                    ) : null}
                    <AppIcon name={link.icon} size={17} />
                    {!sidebarCollapsed ? <span className="truncate">{link.label}</span> : null}
                  </Link>
                );
              })}
            </nav>

            <div
              className="border-t"
              style={{
                padding: 'var(--token-primitive-spacing-2-5)',
                borderColor: 'var(--token-semantic-colors-border-subtle)',
              }}
            >
              {!sidebarCollapsed ? (
                <>
                  <div
                    className="flex items-center"
                    style={{ gap: 'var(--token-primitive-spacing-2)' }}
                  >
                    <div
                      className="flex shrink-0 items-center justify-center rounded-full font-bold"
                      style={{
                        width: 'var(--token-semantic-sizes-avatar-sm)',
                        height: 'var(--token-semantic-sizes-avatar-sm)',
                        fontSize: 'var(--token-semantic-typography-caption-size)',
                        backgroundColor: 'var(--token-semantic-colors-interaction-primary-default)',
                        color: 'var(--token-semantic-colors-interaction-on-primary)',
                      }}
                    >
                      {initials}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p
                        className="truncate font-semibold"
                        style={{
                          fontSize: 'var(--token-semantic-typography-caption-size)',
                          color: 'var(--token-semantic-colors-text-primary)',
                        }}
                      >
                        {displayName}
                      </p>
                      <p
                        className="truncate"
                        style={{
                          fontSize: 'var(--token-semantic-typography-overline-size)',
                          color: 'var(--token-semantic-colors-text-secondary)',
                        }}
                      >
                        {vendor?.status || 'Partner'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={toggleTheme}
                      aria-label={`Switch to ${isDark ? 'light' : 'dark'} theme`}
                      title={`Switch to ${isDark ? 'light' : 'dark'} theme`}
                      className="inline-flex shrink-0 items-center justify-center rounded-full border cursor-pointer hover:bg-surface-muted"
                      style={{
                        width: 'var(--token-semantic-sizes-touch-target-min)',
                        height: 'var(--token-semantic-sizes-touch-target-min)',
                        borderColor: 'var(--token-semantic-colors-border-default)',
                        color: 'var(--token-semantic-colors-text-secondary)',
                      }}
                    >
                      <AppIcon name={isDark ? 'sun' : 'moon'} size={16} />
                    </button>
                  </div>

                  <div
                    className="mt-2 flex items-center justify-between border-t pt-1"
                    style={{
                      gap: 'var(--token-primitive-spacing-1-5)',
                      borderColor: 'var(--token-semantic-colors-border-subtle)',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => void openTravelerMode()}
                      disabled={switchingToTraveler}
                      className="inline-flex items-center gap-1.5 rounded-md px-2 font-semibold hover:bg-surface-muted cursor-pointer disabled:opacity-60"
                      style={{
                        minHeight: 'var(--token-semantic-sizes-touch-target-min)',
                        fontSize: 'var(--token-semantic-typography-caption-size)',
                        color: 'var(--token-semantic-colors-text-link)',
                      }}
                    >
                      <AppIcon name="plane" size={14} />
                      <span>{switchingToTraveler ? 'Switching…' : 'Traveler Mode'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await logout();
                        router.replace('/login');
                      }}
                      className="inline-flex items-center rounded-md px-2 font-semibold hover:bg-surface-muted cursor-pointer"
                      style={{
                        minHeight: 'var(--token-semantic-sizes-touch-target-min)',
                        fontSize: 'var(--token-semantic-typography-caption-size)',
                        color: 'var(--token-semantic-colors-feedback-error-text)',
                      }}
                    >
                      Sign Out
                    </button>
                  </div>
                </>
              ) : (
                <div className="flex flex-col items-center gap-1">
                  <button
                    type="button"
                    onClick={toggleTheme}
                    aria-label={`Switch to ${isDark ? 'light' : 'dark'} theme`}
                    title={`Switch to ${isDark ? 'light' : 'dark'} theme`}
                    className="inline-flex items-center justify-center rounded-full border cursor-pointer hover:bg-surface-muted"
                    style={{
                      width: 'var(--token-semantic-sizes-touch-target-min)',
                      height: 'var(--token-semantic-sizes-touch-target-min)',
                      borderColor: 'var(--token-semantic-colors-border-default)',
                      color: 'var(--token-semantic-colors-text-secondary)',
                    }}
                  >
                    <AppIcon name={isDark ? 'sun' : 'moon'} size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() => void openTravelerMode()}
                    disabled={switchingToTraveler}
                    aria-label="Switch to Traveler Mode"
                    title="Switch to Traveler Mode"
                    className="inline-flex items-center justify-center rounded-full border cursor-pointer hover:bg-surface-muted"
                    style={{
                      width: 'var(--token-semantic-sizes-touch-target-min)',
                      height: 'var(--token-semantic-sizes-touch-target-min)',
                      borderColor: 'var(--token-semantic-colors-border-default)',
                      color: 'var(--token-semantic-colors-text-link)',
                    }}
                  >
                    <AppIcon name="plane" size={15} />
                  </button>
                </div>
              )}
            </div>
          </aside>

          <div className="flex min-h-dvh min-w-0 flex-1 flex-col">
            <GlobalHeader
              onMenuPress={() => setMobileMenuOpen(true)}
              sidebarCollapsed={sidebarCollapsed}
            />

            <main
              className="app-main-container mx-auto w-full min-w-0 flex-1 px-3 py-4 sm:px-6 sm:py-6"
              style={{
                paddingBottom:
                  'calc(var(--token-semantic-sizes-bottom-bar-height) + var(--token-semantic-spacing-safe-bottom) + var(--token-primitive-spacing-6))',
              }}
            >
              {children}
            </main>
          </div>

          <nav
            aria-label="Business navigation"
            className="vendor-mobile-nav glass-panel-prominent fixed inset-x-0 bottom-0 flex items-center justify-around border-t safe-pb safe-pl safe-pr md:hidden"
            style={{
              zIndex: 'var(--token-semantic-z-index-overlay)',
              borderColor: 'var(--token-semantic-colors-border-subtle)',
              minHeight: 'var(--token-semantic-sizes-bottom-bar-height)',
            }}
          >
            {MOBILE_PRIMARY_LINKS.map((link) => {
              const active = isLinkActive(pathname, link.href);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={active ? 'page' : undefined}
                  className="flex min-w-0 flex-1 flex-col items-center justify-center rounded-xl px-1 font-medium"
                  style={{
                    minHeight: 'var(--token-semantic-sizes-touch-target-min)',
                    gap: 'var(--token-primitive-spacing-0-5)',
                    fontSize: 'var(--token-semantic-typography-overline-size)',
                    backgroundColor: active
                      ? 'var(--token-semantic-colors-business-accent-soft, var(--token-semantic-colors-interaction-primary-soft))'
                      : 'var(--token-semantic-colors-surface-raised)',
                    color: active
                      ? 'var(--token-semantic-colors-business-accent)'
                      : 'var(--token-semantic-colors-text-secondary)',
                  }}
                >
                  <AppIcon name={link.icon} size={17} />
                  <span className="max-w-full truncate">{link.shortLabel}</span>
                </Link>
              );
            })}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="More partner options"
              className="flex min-w-0 flex-1 flex-col items-center justify-center rounded-xl px-1 font-medium cursor-pointer"
              style={{
                minHeight: 'var(--token-semantic-sizes-touch-target-min)',
                gap: 'var(--token-primitive-spacing-0-5)',
                fontSize: 'var(--token-semantic-typography-overline-size)',
                color: 'var(--token-semantic-colors-text-secondary)',
              }}
            >
              <AppIcon name="more-horizontal" size={17} />
              <span className="max-w-full truncate">More</span>
            </button>
          </nav>

          <Modal
            isOpen={mobileMenuOpen}
            onClose={() => setMobileMenuOpen(false)}
            variant="drawer"
            size="sm"
            title="Partner Portal"
            description={displayName}
          >
            <div className="flex flex-col" style={{ gap: 'var(--token-primitive-spacing-2)' }}>
              <div>
                <label
                  htmlFor={mobileRegionSelectId}
                  className="mb-1 block font-semibold uppercase"
                  style={{
                    fontSize: 'var(--token-semantic-typography-overline-size)',
                    color: 'var(--token-semantic-colors-text-tertiary)',
                  }}
                >
                  Operating Region
                </label>
                <select
                  id={mobileRegionSelectId}
                  value={regionCode}
                  onChange={async (e) => {
                    await setRegionCode(e.target.value as RegionCode);
                    setMobileMenuOpen(false);
                    router.refresh();
                  }}
                  className="w-full rounded-lg border px-3 font-semibold"
                  style={{
                    minHeight: 'var(--token-semantic-sizes-touch-target-min)',
                    fontSize: 'var(--token-semantic-typography-body-size)',
                    borderColor: 'var(--token-semantic-colors-border-default)',
                    backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                    color: 'var(--token-semantic-colors-text-primary)',
                  }}
                >
                  {REGIONS.map((r) => (
                    <option key={r} value={r}>
                      {r} Region
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                {VENDOR_NAV_LINKS.map((link) => {
                  const active = isLinkActive(pathname, link.href);
                  return (
                    <Link
                      key={link.href}
                      href={link.href}
                      onClick={() => setMobileMenuOpen(false)}
                      aria-current={active ? 'page' : undefined}
                      className="flex items-center rounded-lg border px-3 font-semibold"
                      style={{
                        minHeight: 'var(--token-semantic-sizes-touch-target-min)',
                        gap: 'var(--token-primitive-spacing-2-5)',
                        borderColor: active
                          ? 'var(--token-semantic-colors-interaction-primary-default)'
                          : 'var(--token-semantic-colors-border-subtle)',
                        backgroundColor: active
                          ? 'var(--token-semantic-colors-business-accent-soft, var(--token-semantic-colors-interaction-primary-soft))'
                          : 'var(--token-semantic-colors-surface-raised)',
                        color: active
                          ? 'var(--token-semantic-colors-business-accent)'
                          : 'var(--token-semantic-colors-text-primary)',
                        fontSize: 'var(--token-semantic-typography-body-size)',
                      }}
                    >
                      <AppIcon name={link.icon} size={17} />
                      <span>{link.label}</span>
                    </Link>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-subtle">
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="flex items-center justify-center gap-2 rounded-lg border px-3 font-semibold cursor-pointer"
                  style={{
                    minHeight: 'var(--token-semantic-sizes-touch-target-min)',
                    borderColor: 'var(--token-semantic-colors-border-default)',
                    color: 'var(--token-semantic-colors-text-primary)',
                    fontSize: 'var(--token-semantic-typography-caption-size)',
                  }}
                >
                  <AppIcon name={isDark ? 'sun' : 'moon'} size={16} />
                  <span>{isDark ? 'Light Theme' : 'Dark Theme'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void openTravelerMode()}
                  disabled={switchingToTraveler}
                  className="flex items-center justify-center gap-2 rounded-lg border px-3 font-semibold cursor-pointer disabled:opacity-60"
                  style={{
                    minHeight: 'var(--token-semantic-sizes-touch-target-min)',
                    borderColor: 'var(--token-semantic-colors-border-default)',
                    color: 'var(--token-semantic-colors-text-link)',
                    fontSize: 'var(--token-semantic-typography-caption-size)',
                  }}
                >
                  <AppIcon name="plane" size={16} />
                  <span>{switchingToTraveler ? 'Switching…' : 'Traveler'}</span>
                </button>
              </div>

              <PwaInstallButton className="w-full" />

              <button
                type="button"
                onClick={async () => {
                  setMobileMenuOpen(false);
                  await logout();
                  router.replace('/login');
                }}
                className="flex items-center justify-center rounded-lg border px-3 font-semibold cursor-pointer"
                style={{
                  minHeight: 'var(--token-semantic-sizes-touch-target-min)',
                  borderColor: 'var(--token-semantic-colors-feedback-error-border)',
                  color: 'var(--token-semantic-colors-feedback-error-text)',
                  fontSize: 'var(--token-semantic-typography-body-size)',
                }}
              >
                Sign Out
              </button>
            </div>
          </Modal>
      </div>
    </RoleGuard>
  );
}
