type RecordValue = Record<string, unknown>;
type DraftScope = { vendorId: string; region: string };
const record = (value: unknown): RecordValue | null =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as RecordValue : null;
const key = (value: unknown) =>
  typeof value === 'string' ? value.trim().toLowerCase() : '';

/** No inferred category or fallback to the first regional option. */
export function explicitDraftCategory(value: string, options: ReadonlyArray<{ key: string }>): string {
  return value && options.some((option) => option.key === value) ? value : '';
}

/** An accepted HTTP status is insufficient. The server must identify the exact
 * persisted private draft, current owner and region before we navigate. */
export function verifiedCreatedDraft(
  raw: unknown,
  scope: DraftScope,
  requested: { businessName?: unknown; category?: unknown },
): string | null {
  const result = record(raw);
  const data = record(result?.data);
  if (result?.success !== true || !data || data.vendorId !== scope.vendorId ||
      data.regionCode !== scope.region || data.status !== 'draft' ||
      key(data.verificationStatus) !== 'pending' ||
      typeof data.id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(data.id) ||
      typeof requested.businessName !== 'string' ||
      data.businessName !== requested.businessName.trim() ||
      !key(requested.category) || key(data.category) !== key(requested.category)) return null;
  return data.id;
}

export function draftResultUncertain(error: unknown): boolean {
  const e = record(error);
  const status = typeof e?.status === 'number' ? e.status : e?.statusCode;
  return e?.code === 'DRAFT_CREATE_UNCONFIRMED' ||
    typeof status !== 'number' || status === 0 || status === 408 ||
    status === 409 || status === 429 || status >= 500;
}

export function draftNextHref(id: string, exit: boolean): string {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) throw new Error('Invalid listing identity');
  return exit ? '/vendor' : `/vendor/businesses/${id}/services?create=1`;
}

/** A private preview must not imply a reservation can be requested merely
 * because a service has a price, is mapped, or a listing was verified. */
export function servicePreviewBookingMode(
  listing: { status?: unknown; verificationStatus?: unknown; kycState?: unknown; isOpen?: unknown; deletedAt?: unknown },
  service: { status?: unknown; isAvailable?: unknown; instantBook?: unknown },
  capabilities: { isQuoteOnly?: unknown; supportsTimeSlots?: unknown } | null,
): 'unavailable' | 'unverified' | 'quote' | 'slot' | 'request' {
  const approved = key(listing.kycState) === 'approved_live' || ['approved', 'verified'].includes(key(listing.verificationStatus));
  if (key(listing.status) !== 'active' || !approved ||
      listing.isOpen !== true || listing.deletedAt ||
      ['rejected', 'suspended', 'revoked'].includes(key(listing.verificationStatus)) ||
      ['rejected', 'suspended_docs_expired'].includes(key(listing.kycState)) ||
      key(service.status) !== 'published' || service.isAvailable !== true) return 'unavailable';
  if (!capabilities) return 'unverified';
  if (capabilities.isQuoteOnly === true) return 'quote';
  if (capabilities.supportsTimeSlots === true) return 'slot';
  // A static preview never guarantees inventory or instant confirmation.
  return 'request';
}

export function servicePreviewPriceMinor(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

/** Confirm a complete page from the exact regional request; an error or malformed
 * envelope must never become an empty directory. */
export function verifiedListingPage(raw: unknown, page: number, limit: number, region: string): boolean {
  const envelope=record(raw), pagination=record(envelope?.pagination);
  if(envelope?.success!==true || !Array.isArray(envelope.data) || !pagination ||
    pagination.page!==page || pagination.limit!==limit ||
    typeof pagination.total!=='number' || !Number.isSafeInteger(pagination.total) ||
    pagination.total<0 || envelope.data.length!== Math.min(limit,Math.max(0,pagination.total-(page-1)*limit))) return false;
  const ids=new Set<string>();
  return envelope.data.every(rawRow=>{
    const row=record(rawRow);
    if(!row||typeof row.id!=='string'||!row.id||ids.has(row.id)||
      typeof row.businessName!=='string'||!row.businessName.trim()||
      typeof row.category!=='string'||!row.category||
      typeof row.status!=='string'||!row.status||
      (typeof row.regionCode==='string'&&row.regionCode!==region))return false;
    ids.add(row.id); return true;
  });
}
export function verifiedListingDetail(raw:unknown,id:string,region:string):boolean {
  const envelope=record(raw), row=record(envelope?.data);
  return envelope?.success===true&&row?.id===id&&typeof row.businessName==='string'&&row.businessName.trim().length>0&&
    (typeof row.regionCode!=='string'||row.regionCode===region);
}
export function listingReadFailure(error:unknown):string {
  const e=record(error);
  return e?.status===404?'This listing is not available. Return to My Listings or retry.':
    e?.status===403||e?.status===401?'Your current account or region does not have access. Check your session and retry.':
    'The listing could not be verified. It may still exist; check your connection and retry.';
}
