/** App-update prompts must never open an arbitrary URL or a native deep link. */
export function trustedUpdateLink(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const raw = value.trim();
  if (!raw || raw.length > 512 || /[\s\\%@#]/.test(raw)) return null;
  if (/^https:\/\/(?:www\.)?wakeru\.net\/(?:download\/?)?$/.test(raw))
    return raw;
  if (raw === 'https://wakeru.net' || raw === 'https://www.wakeru.net')
    return `${raw}/`;
  if (
    raw === 'https://play.google.com/store/apps/details?id=com.wakeru.tripsplit'
  )
    return raw;
  const release =
    /^https:\/\/github\.com\/(?:wakeru-app\/releases|manishsing-dev\/TripSplitNativeApp)\/releases(?:\/(?:latest(?:\/download\/[a-zA-Z0-9._-]+\.apk)?|tag\/[a-zA-Z0-9._-]+|download\/[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+\.apk))?\/?$/;
  if (
    release.test(raw) &&
    !raw.split('/').some(part => part === '.' || part === '..')
  )
    return raw;
  return null;
}

/** A notice-only broadcast has no external download action. */
export function trustedBroadcastLink(value: unknown): string | null {
  return value === '/notifications' ? value : trustedUpdateLink(value);
}

/** Notification navigation stays within this application. */
export function normalizeNotificationActionUrl(rawUrl?: string): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || /[\\\u0000-\u001f\u007f]|%(?:00|0a|0d|25|2f|5c)/i.test(trimmed)) return null;
  try {
    const base = 'https://notification-route.invalid';
    const url = new URL(trimmed, base);
    if (url.origin !== base || url.username || url.password) return null;
  } catch { return null; }
  const settleMatch = trimmed.match(/^\/trips\/([^/]+)\/settle(?:\/.*)?$/);
  if (settleMatch?.[1]) return `/settlements/${settleMatch[1]}`;
  const expenseMatch = trimmed.match(/^\/trips\/[^/]+\/expenses\/([^/]+)$/);
  if (expenseMatch?.[1]) return `/expenses/${expenseMatch[1]}`;
  return trimmed;
}

/** Android-only channels must never masquerade as web or iOS releases. */
export function trustedReleaseLink(value: unknown, platform: unknown): string | null {
  const link = trustedUpdateLink(value);
  if (!link || !['android', 'ios', 'web'].includes(String(platform))) return null;
  if (platform === 'android') return link;
  return /^https:\/\/(?:www\.)?wakeru\.net\//.test(link) ? link : null;
}
