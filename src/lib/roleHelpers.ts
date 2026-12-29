import type { CanonicalUserRole, IUser, UserActiveMode } from '@/types/user.types';

export const LAST_ACTIVE_MODE_KEY = 'wakeru_last_active_mode';

export function readPersistedActiveMode(): UserActiveMode | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LAST_ACTIVE_MODE_KEY);
    if (raw === 'vendor' || raw === 'customer') return raw;
    return null;
  } catch {
    return null;
  }
}

export function writePersistedActiveMode(mode: UserActiveMode): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LAST_ACTIVE_MODE_KEY, mode);
  } catch {
    // Non-fatal storage write issue
  }
}

export function clearPersistedActiveMode(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(LAST_ACTIVE_MODE_KEY);
  } catch {
    // Non-fatal storage clear issue
  }
}

export function getUserRoles(user?: Partial<IUser> | null): CanonicalUserRole[] {
  const roleSet = new Set<CanonicalUserRole>(['customer']);
  const candidates = [
    user?.role,
    ...(Array.isArray(user?.roles) ? user.roles : []),
  ];
  for (const r of candidates) {
    const norm = String(r || '').toLowerCase().trim();
    if (norm === 'vendor' || norm === 'business') {
      roleSet.add('vendor');
    } else if (norm === 'admin' || norm === 'superadmin') {
      roleSet.add('admin');
    }
  }
  return Array.from(roleSet);
}

export function getUserActiveMode(user?: Partial<IUser> | null): UserActiveMode {
  const roles = getUserRoles(user);
  return user?.activeMode === 'vendor' && roles.includes('vendor')
    ? 'vendor'
    : 'customer';
}

export function isAdminUser(user?: Partial<IUser> | null): boolean {
  const roles = getUserRoles(user);
  return (
    roles.includes('admin') ||
    user?.role === 'admin' ||
    user?.role === 'superadmin'
  );
}

/** Global admin permission is not authority to change platform roles. */
export function canManagePlatformRoles(user?: Partial<IUser> | null): boolean {
  return user?.role === 'superadmin';
}

export function resolveStartupActiveMode(
  user?: Partial<IUser> | null,
  persistedMode?: UserActiveMode | null,
): UserActiveMode {
  const roles = getUserRoles(user);
  if (!roles.includes('vendor')) return 'customer';
  if (user?.activeMode === 'vendor' || user?.activeMode === 'customer') {
    return persistedMode &&
      (persistedMode === 'vendor' || persistedMode === 'customer')
      ? persistedMode
      : user.activeMode;
  }
  return persistedMode === 'vendor' ? 'vendor' : 'customer';
}

export function resolveModeHomeRoute(mode: UserActiveMode): string {
  return mode === 'vendor' ? '/vendor' : '/dashboard';
}

export const MODE_FLIP_DURATION_MS = 400;
export const MODE_FLIP_HALF_MS = MODE_FLIP_DURATION_MS / 2;
