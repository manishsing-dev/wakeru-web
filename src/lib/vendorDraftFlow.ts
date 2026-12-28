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

/**
 * Static preview is not booking authority. Mirror the server's current listing
 * and service gates, then require a fresh, scoped launch checklist (which reads
 * vendor status). Unknown/legacy data never implies bookability.
 */
export function servicePreviewBookingMode(
  listing: { id?: unknown; status?: unknown; verificationStatus?: unknown; kycState?: unknown; isOpen?: unknown; deletedAt?: unknown; listingPaymentMode?: unknown },
  service: { businessId?: unknown; status?: unknown; isAvailable?: unknown; instantBook?: unknown; archivedAt?: unknown; deletedAt?: unknown; basePriceMinor?: unknown; currency?: unknown },
  capabilities: { isQuoteOnly?: unknown; supportsTimeSlots?: unknown; pricingModel?: unknown; bookingFlowMode?: unknown } | null,
  visibilityConfirmed = false,
): 'unavailable' | 'unverified' | 'quote' | 'slot' | 'request' {
  if (listing.status !== 'active' || listing.verificationStatus !== 'verified' ||
      listing.kycState !== 'APPROVED_LIVE' || listing.isOpen !== true || listing.deletedAt ||
      service.status !== 'published' || service.isAvailable !== true || service.archivedAt || service.deletedAt) return 'unavailable';
  if (!visibilityConfirmed || typeof listing.id !== 'string' || service.businessId !== listing.id || !capabilities) return 'unverified';
  if (capabilities.isQuoteOnly === true || capabilities.bookingFlowMode === 'QUOTE_FIRST' ||
      capabilities.pricingModel === 'VENDOR_QUOTE') return 'quote';
  // Exact positive minor units and an explicitly DIRECT listing are required.
  // Never invent money from a display-only or legacy price field.
  if (listing.listingPaymentMode !== 'DIRECT' || servicePreviewPriceMinor(service.basePriceMinor) === null ||
      Number(service.basePriceMinor) <= 0 || previewCurrencyExponent(service.currency) === null) return 'unavailable';
  if (capabilities.isQuoteOnly !== false || typeof capabilities.supportsTimeSlots !== 'boolean') return 'unverified';
  if (capabilities.supportsTimeSlots) return 'slot';
  return 'request';
}

/** Static server currency specifications; dynamically registered codes are displayed
 * as unverified until the exact exponent is supplied to this preview. */
export function previewCurrencyExponent(currency: unknown): 0|2|3|null {
  if (typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency)) return null;
  if (['JPY','KRW','VND','CLP','ISK'].includes(currency)) return 0;
  if (['BHD','KWD','OMR','JOD'].includes(currency)) return 3;
  if (['INR','USD','EUR','GBP','AUD','CAD','CHF','SGD','AED','SAR','THB','MYR','IDR','PHP'].includes(currency)) return 2;
  return null;
}

/** Checklist is advice, not a write permission. Accept current public visibility
 * only when authoritative server lifecycle proof and business identity agree. */
export function previewListingVisibility(listing: unknown, raw: unknown): boolean {
  const b=record(listing), c=record(raw), lifecycle=record(c?.lifecycle);
  return !!b && !!c && c.businessId===b.id && b.status==='active' &&
    b.verificationStatus==='verified' && b.kycState==='APPROVED_LIVE' && b.isOpen===true && !b.deletedAt &&
    lifecycle?.stage==='live' && lifecycle.isPubliclyVisible===true && lifecycle.isLiveOrApproved===true;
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
