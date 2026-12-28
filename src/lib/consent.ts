export type OptionalConsentKey =
  | 'location'
  | 'camera'
  | 'contacts'
  | 'marketing'
  | 'analytics';

export interface ConsentToggleState {
  location: boolean;
  camera: boolean;
  contacts: boolean;
  marketing: boolean;
  analytics: boolean;
}

export interface StoredAnonymousConsent extends ConsentToggleState {
  hasRecordedDecision: boolean;
  source: 'banner' | 'settings';
  updatedAt: string;
}

export const CONSENT_STORAGE_KEY = 'wakeru_consent_preferences_v1';
export const CONSENT_CHANGED_EVENT = 'wakeru:consent-changed';

export const DEFAULT_OPTIONAL_CONSENT: ConsentToggleState = {
  location: false,
  camera: false,
  contacts: false,
  marketing: false,
  analytics: false,
};

export interface ConsentCategoryDescriptor {
  key: OptionalConsentKey;
  title: string;
  purpose: string;
  impactIfDisabled: string;
}

export const OPTIONAL_CONSENT_DESCRIPTORS: readonly ConsentCategoryDescriptor[] = [
  {
    key: 'location',
    title: 'Location Data',
    purpose:
      'Used to plot trip route stops on interactive maps, surface nearby verified stays and dining in Discover, and geotag travel expenses.',
    impactIfDisabled:
      'Trip route maps remain viewable via manual pins, but automatic city suggestions, "Near Me" discovery, and GPS-based stop tagging will not work.',
  },
  {
    key: 'camera',
    title: 'Camera & Receipt Media (OCR)',
    purpose:
      'Used when you photograph paper bills or upload receipt images for automated line-item OCR parsing and verification.',
    impactIfDisabled:
      'In-app receipt scanning and automatic line-item extraction will be unavailable; you can still add and split expenses manually.',
  },
  {
    key: 'contacts',
    title: 'Contacts & Friend Discovery',
    purpose:
      'Used strictly on demand when you look up companions by email/phone or invite travel mates into shared trips and settlement ledgers.',
    impactIfDisabled:
      'Contact lookup suggestions and one-tap companion invites will be disabled; you can still join or share trips using manual trip codes.',
  },
  {
    key: 'marketing',
    title: 'Marketing Communications',
    purpose:
      'Used for occasional Wakeru product release announcements, seasonal travel offers, and curated community trip highlights.',
    impactIfDisabled:
      'You will not receive promotional updates or partner offers. Essential security, password-reset, and settlement alerts still work.',
  },
  {
    key: 'analytics',
    title: 'Anonymized Product Analytics',
    purpose:
      'Used to measure feature reliability, page load stability, and aggregate usage patterns to improve split workflows and app performance.',
    impactIfDisabled:
      'Non-essential telemetry and personalized usage trend diagnostics stay off; core expense tracking and settlements remain unaffected.',
  },
];

export function readAnonymousConsent(): StoredAnonymousConsent | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(CONSENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredAnonymousConsent> | null;
    if (!parsed || parsed.hasRecordedDecision !== true) return null;
    return {
      location: parsed.location === true,
      camera: parsed.camera === true,
      contacts: parsed.contacts === true,
      marketing: parsed.marketing === true,
      analytics: parsed.analytics === true,
      hasRecordedDecision: true,
      source: parsed.source === 'banner' ? 'banner' : 'settings',
      updatedAt:
        typeof parsed.updatedAt === 'string'
          ? parsed.updatedAt
          : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function writeAnonymousConsent(
  values: ConsentToggleState,
  source: 'banner' | 'settings',
): StoredAnonymousConsent | null {
  if (typeof window === 'undefined') return null;
  const payload: StoredAnonymousConsent = {
    location: Boolean(values.location),
    camera: Boolean(values.camera),
    contacts: Boolean(values.contacts),
    marketing: Boolean(values.marketing),
    analytics: Boolean(values.analytics),
    hasRecordedDecision: true,
    source,
    updatedAt: new Date().toISOString(),
  };
  try {
    window.localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(payload));
    window.dispatchEvent(new CustomEvent(CONSENT_CHANGED_EVENT, { detail: payload }));
  } catch {
    // Do not report a saved preference when storage is unavailable.
    return null;
  }
  return payload;
}

export function buildAcceptAllConsent(): ConsentToggleState {
  return {
    location: true,
    camera: true,
    contacts: true,
    marketing: true,
    analytics: true,
  };
}

export function buildRejectNonEssentialConsent(): ConsentToggleState {
  return { ...DEFAULT_OPTIONAL_CONSENT };
}
