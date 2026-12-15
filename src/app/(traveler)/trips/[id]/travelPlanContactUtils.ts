import type { IContact } from '@/types/travelPlan.types';

const PLACEHOLDER_CONTACT_VALUES = new Set([
  'not provided',
  'n/a',
  'na',
  'none',
  'null',
  'undefined',
  'tbd',
  'unknown',
  '-',
  '--',
  '—',
]);

/**
 * Strips whitespace and known placeholder strings (such as backend-seeded
 * "Not provided") so empty templates never count as usable saved contacts or
 * produce broken tel:/mailto:/maps actions.
 */
export function cleanContactField(value?: string | null): string {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (!trimmed) return '';
  if (PLACEHOLDER_CONTACT_VALUES.has(trimmed.toLowerCase())) return '';
  return trimmed;
}

export function getContactTelHref(phone?: string | null): string | undefined {
  const clean = cleanContactField(phone);
  if (!clean || !/\d/.test(clean)) return undefined;
  const normalized = clean.replace(/[\s()-]+/g, '');
  return normalized ? `tel:${normalized}` : undefined;
}

export function getContactMailHref(email?: string | null): string | undefined {
  const clean = cleanContactField(email);
  if (!clean || !clean.includes('@')) return undefined;
  return `mailto:${clean}`;
}

export function getContactDirectionsHref(
  address?: string | null,
): string | undefined {
  const clean = cleanContactField(address);
  if (!clean) return undefined;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(clean)}`;
}

export function isUsableContact(contact: IContact): boolean {
  return Boolean(
    cleanContactField(contact.phone) ||
      cleanContactField(contact.email) ||
      cleanContactField(contact.address),
  );
}

export function partitionTravelPlanContacts(contacts: IContact[]): {
  savedContacts: IContact[];
  suggestedContacts: IContact[];
} {
  const savedContacts: IContact[] = [];
  const suggestedContacts: IContact[] = [];

  for (const contact of contacts) {
    if (isUsableContact(contact)) {
      savedContacts.push(contact);
    } else {
      suggestedContacts.push(contact);
    }
  }

  return { savedContacts, suggestedContacts };
}
