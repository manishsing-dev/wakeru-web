const USER_LOCAL_STORAGE_KEYS = [
  'wakeru:voucher_bookings_v1',
  'wakeru:vouchers_v1',
  'wakeru_saved_venues_v1',
  'wakeru_saved_venues',
  'wakeru_wishlist_ids_v1',
  'wakeru_last_active_mode',
  'dismiss_onboarding',
  'crew_invited',
  'balances_checked',
] as const;

const USER_LOCAL_STORAGE_PREFIXES = [
  'wakeru_community_feed_',
  'wakeru_community_detail_',
  'wakeru_bg_pattern_',
] as const;

const USER_SESSION_STORAGE_KEYS = [
  'wakeru_pending_receipt',
] as const;

/**
 * Tears down all client-side user-specific persisted storage items,
 * active workspace mode, and service-worker caches on logout or account switch.
 */
export function clearClientSessionData(options?: {
  onBeforeClear?: () => void;
}): void {
  options?.onBeforeClear?.();

  if (typeof window === 'undefined') {
    return;
  }

  try {
    for (const key of USER_LOCAL_STORAGE_KEYS) {
      window.localStorage.removeItem(key);
    }

    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (
        key &&
        USER_LOCAL_STORAGE_PREFIXES.some((prefix) => key.startsWith(prefix))
      ) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage access errors in restricted contexts
  }

  try {
    for (const key of USER_SESSION_STORAGE_KEYS) {
      window.sessionStorage.removeItem(key);
    }
  } catch {
    // Ignore sessionStorage access errors
  }

  try {
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({ type: 'WAKERU_LOGOUT' });
    }
  } catch {
    // Ignore service worker messaging errors
  }
}
