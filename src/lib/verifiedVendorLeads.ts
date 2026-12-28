import type { BusinessLead, BusinessConversation, Business } from '../types/local.types';

export type NormalizedLeadStatus = 'new' | 'contacted' | 'interested' | 'converted' | 'closed';

const statuses = new Set<string>(['new', 'contacted', 'interested', 'converted', 'closed']);
const interactions = new Set<string>(['call', 'whatsapp', 'directions', 'enquiry', 'availability_request']);

function record(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function token(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function optionalText(value: unknown): boolean {
  return value == null || typeof value === 'string';
}

function nonnegative(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function validDate(value: unknown): value is string {
  return token(value) && Number.isFinite(Date.parse(value));
}

function inRegion(row: Record<string, unknown>, region?: string): boolean {
  return row.regionCode == null || !region || row.regionCode === region;
}

export type LeadFollowUpFilter = 'all' | 'today' | 'overdue';

export function validLeadFollowUpDate(value: unknown): value is string | null {
  if (value === null) return true;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000-')) return false;
  const date = new Date(value + 'T00:00:00.000Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === value;
}

export function activeLeadFollowUpStatus(status: unknown): boolean {
  return typeof status === 'string' && ['new','contacted','interested'].includes(status.toLowerCase());
}

export function matchesLeadFollowUp(lead: BusinessLead, filter: LeadFollowUpFilter, utcDay: string): boolean {
  if (filter === 'all') return true;
  return activeLeadFollowUpStatus(lead.status) && validLeadFollowUpDate(utcDay) &&
    typeof lead.followUpDate === 'string' && validLeadFollowUpDate(lead.followUpDate) &&
    (filter === 'today' ? lead.followUpDate === utcDay : lead.followUpDate < utcDay);
}

function scopedLead(value: unknown, businessId: string): BusinessLead {
  if (!record(value) || !token(value.id) || value.businessId !== businessId ||
      !token(value.status) || !statuses.has(value.status.toLowerCase()) ||
      !token(value.interactionType) || !interactions.has(value.interactionType.toLowerCase()) ||
      !validDate(value.createdAt) ||
      (value.followUpDate !== undefined && !validLeadFollowUpDate(value.followUpDate)) ||
      !['travelerHash', 'travelerPhone', 'travelerEmail', 'travelerName', 'notes', 'vendorNotes', 'inquiry', 'message']
        .every(key => optionalText(value[key])) ||
      (value.travelerContext != null && (!record(value.travelerContext) || !optionalText(value.travelerContext.enquiryNote)))) {
    throw new Error('An inquiry record could not be verified for this listing.');
  }
  return {
    ...value,
    status: value.status.toLowerCase(),
    interactionType: value.interactionType.toLowerCase(),
  } as BusinessLead;
}

export interface VerifiedLeadPage {
  data: BusinessLead[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}

function parsePagination(value: unknown, page: number, requestedLimit: number) {
  if (!record(value) || value.page !== page ||
      !nonnegative(value.limit) || value.limit < 1 || value.limit > requestedLimit ||
      !nonnegative(value.total) || !nonnegative(value.totalPages) ||
      value.totalPages !== Math.ceil(value.total / value.limit)) {
    throw new Error('Inquiry pagination could not be verified.');
  }
  return { page, limit: value.limit, total: value.total, totalPages: value.totalPages };
}

function leadView(row: BusinessLead): unknown[] {
  return [
    row.id, row.businessId, row.status, row.interactionType, row.createdAt,
    row.followUpDate === undefined ? {unavailable: true} : row.followUpDate,
    row.travelerName, row.travelerHash, row.travelerPhone, row.travelerEmail,
    row.inquiry, row.message, row.notes, row.vendorNotes, row.travelerContext?.enquiryNote,
  ];
}

/** Accept only explicit success and the actual listing, pagination, and row identity. */
export function verifiedLeadPage(
  response: unknown,
  businessId: string,
  page: number,
  requestedLimit: number,
  region?: string,
): VerifiedLeadPage {
  if (!record(response) || response.success !== true) throw new Error('The inquiry list could not be verified.');
  if (response.data !== undefined && !Array.isArray(response.data) && !record(response.data)) {
    throw new Error('The inquiry response contains invalid data.');
  }
  const nested = record(response.data) ? response.data : undefined;
  const arrays = [Array.isArray(response.data) ? response.data : undefined, response.leads, nested?.leads, nested?.items]
    .filter(value => value !== undefined);
  if (arrays.length === 0 || arrays.some(value => !Array.isArray(value))) {
    throw new Error('The inquiry list could not be verified.');
  }
  const pagination = parsePagination(response.pagination ?? nested?.pagination, page, requestedLimit);
  if (response.pagination !== undefined && nested?.pagination !== undefined &&
      JSON.stringify(pagination) !== JSON.stringify(parsePagination(nested.pagination, page, requestedLimit))) {
    throw new Error('Inquiry pagination does not agree.');
  }
  const expectedLength = Math.min(pagination.limit, Math.max(0, pagination.total - (page - 1) * pagination.limit));
  const lists = (arrays as unknown[][]).map(rows => {
    if (rows.length !== expectedLength) throw new Error('The inquiries returned do not match the reported total.');
    const ids = new Set<string>();
    return rows.map(row => {
      if (!record(row) || !inRegion(row, region)) throw new Error('An inquiry belongs to another region.');
      const parsed = scopedLead(row, businessId);
      if (ids.has(parsed.id)) throw new Error('The inquiry page contains duplicate records.');
      ids.add(parsed.id);
      return parsed;
    });
  });
  const data = lists[0];
  for (const alias of lists.slice(1)) {
    if (JSON.stringify(alias.map(leadView)) !== JSON.stringify(data.map(leadView))) {
      throw new Error('The inquiry response contains conflicting records.');
    }
  }
  return { data, pagination };
}

export async function collectVerifiedLeads(
  load: (page: number, limit: number) => Promise<VerifiedLeadPage>,
  maxPages = 50,
): Promise<{ items: BusinessLead[]; total: number }> {
  const first = await load(1, 50);
  const { total, totalPages, limit } = first.pagination;
  if (totalPages > maxPages) {
    throw new Error('This inquiry history exceeds the current review limit. No partial total or search results are shown.');
  }
  const items = [...first.data];
  const ids = new Set(first.data.map(row => row.id));
  for (let page = 2; page <= totalPages; page++) {
    const current = await load(page, limit);
    if (current.pagination.total !== total || current.pagination.totalPages !== totalPages || current.pagination.limit !== limit) {
      throw new Error('The inquiry list changed while loading. Retry to obtain a current snapshot.');
    }
    for (const item of current.data) {
      if (ids.has(item.id)) throw new Error('The inquiry list changed while loading. Retry to obtain a current snapshot.');
      ids.add(item.id);
      items.push(item);
    }
  }
  if (items.length !== total) throw new Error('The complete inquiry history could not be verified.');
  return { items, total };
}

export function verifiedLeadUpdate(
  response: unknown,
  businessId: string,
  leadId: string,
  status: NormalizedLeadStatus,
  region?: string,
): BusinessLead {
  if (!record(response) || response.success !== true || !record(response.data) || !inRegion(response.data, region)) {
    throw new Error('The inquiry update could not be confirmed. Refresh the list before retrying.');
  }
  const row = scopedLead(response.data, businessId);
  if (row.id !== leadId || row.status !== status) {
    throw new Error('The inquiry update could not be confirmed. Refresh the list before retrying.');
  }
  return row;
}

export function verifiedLeadFollowUpUpdate(
  response: unknown,
  businessId: string,
  leadId: string,
  followUpDate: string | null,
  region?: string,
): BusinessLead {
  if (!validLeadFollowUpDate(followUpDate) || !record(response) || response.success !== true ||
      !record(response.data) || !inRegion(response.data, region)) {
    throw new Error('The follow-up date could not be confirmed. Refresh the inquiry before retrying.');
  }
  const lead = scopedLead(response.data, businessId);
  if (lead.id !== leadId || !activeLeadFollowUpStatus(lead.status) || lead.followUpDate !== followUpDate) {
    throw new Error('The follow-up date could not be confirmed. Refresh the inquiry before retrying.');
  }
  return lead;
}

export function verifiedListingChoices(response: unknown, region?: string, vendorId?: string): Business[] {
  if (!record(response) || response.success !== true || !Array.isArray(response.data)) throw new Error('The listing directory could not be verified.');
  const ids = new Set<string>();
  for (const row of response.data) {
    if (!record(row) || !token(row.id) || !token(row.businessName) || ids.has(row.id) || !inRegion(row, region) ||
        (vendorId && row.vendorId != null && row.vendorId !== vendorId)) throw new Error('The listing directory could not be verified.');
    ids.add(row.id);
  }
  return response.data as Business[];
}

export function verifiedInboxConversations(response: unknown, businessId?: string, region?: string, allowedBusinessIds?: readonly string[]): BusinessConversation[] {
  if (!record(response) || response.success !== true || !Array.isArray(response.data)) throw new Error('The message inbox could not be verified.');
  const ids = new Set<string>();
  for (const row of response.data) {
    if (!record(row) || !token(row.id) || !token(row.businessId) || ids.has(row.id) ||
        (businessId && row.businessId !== businessId) || (allowedBusinessIds && !allowedBusinessIds.includes(row.businessId)) || !inRegion(row, region) ||
        !nonnegative(row.unreadByVendor) || !optionalText(row.travelerName) || !optionalText(row.lastMessagePreview) ||
        (row.lastMessageAt != null && !validDate(row.lastMessageAt)) ||
        (row.business != null && (!record(row.business) || row.business.id !== row.businessId || !optionalText(row.business.businessName)))) {
      throw new Error('A message conversation could not be verified for this listing.');
    }
    ids.add(row.id);
  }
  return response.data as BusinessConversation[];
}

export function leadInquiry(lead: BusinessLead): string {
  return lead.travelerContext?.enquiryNote || lead.inquiry || lead.message || 'No message was included with this inquiry.';
}

export function internationalContactPhone(value?: string | null): string | undefined {
  if (!value || !/^\+[1-9][0-9\s().-]{6,23}$/.test(value.trim())) return undefined;
  const number = value.replace(/[^0-9]/g, '');
  return /^[1-9][0-9]{6,14}$/.test(number) ? '+' + number : undefined;
}

export function contactEmail(value?: string | null): string | undefined {
  if (!value || !/^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(value)) return undefined;
  return value;
}
