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
  if (!clean || !/^[+0-9 ()-]+$/.test(clean)) return undefined;
  const normalized = clean.replace(/[ ()-]+/g, '');
  return /^\+?[0-9]{2,15}$/.test(normalized) ? `tel:${normalized}` : undefined;
}

export function getContactMailHref(email?: string | null): string | undefined {
  const clean = cleanContactField(email);
  if (!clean || clean.length > 254 ||
      !/^[A-Za-z0-9._+\-]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/.test(clean)) return undefined;
  return `mailto:${clean}`;
}

export function getContactDirectionsHref(
  address?: string | null,
): string | undefined {
  const clean = cleanContactField(address);
  if (!clean || clean.length > 500 || Array.from(clean).some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)) return undefined;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(clean)}`;
}

export function isUsableContact(contact: IContact): boolean {
  return Boolean(
    getContactTelHref(contact.phone) ||
      getContactMailHref(contact.email) ||
      getContactDirectionsHref(contact.address),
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

/** A successfully loaded empty list is authoritative; never resurrect a stale plan or another trip. */
export function currentContactRows(result: {
  data?: IContact[];
  isSuccess: boolean;
  isError: boolean;
  isPlaceholderData?: boolean;
  isFetching?: boolean;
}): IContact[] {
  return result.isSuccess && !result.isError && !result.isPlaceholderData && !result.isFetching && Array.isArray(result.data)
    ? result.data : [];
}
