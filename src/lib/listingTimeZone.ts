/** Do not derive the listing time zone from the browser, region or country. */
export function isExplicitListingTimeZone(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 100 ||
      !/^(?:UTC|[A-Za-z][A-Za-z0-9_+.-]*(?:\/[A-Za-z0-9_+.-]+)+)$/.test(value)) return false;
  try { new Intl.DateTimeFormat('en-US', { timeZone: value }).format(0); return true; }
  catch { return false; }
}

export function listingTimeZoneReceipt(
  raw: unknown, expected: { id: string; vendorId: string; regionCode: string; timeZone: string },
): boolean {
  if (!raw || typeof raw !== 'object') return false;
  const envelope = raw as Record<string, unknown>;
  if (envelope.success !== true || !envelope.data || typeof envelope.data !== 'object') return false;
  const row = envelope.data as Record<string, unknown>;
  return row.id === expected.id && row.vendorId === expected.vendorId &&
    row.regionCode === expected.regionCode && row.timeZone === expected.timeZone &&
    isExplicitListingTimeZone(row.timeZone);
}

/** Exact current owner/region identity is required before interpreting a listing calendar. */
export function verifiedListingZone(value:unknown, expected:{id:string;vendorId:string;regionCode:string}):string|null{
  if(!value||typeof value!=='object')return null;
  const row=value as Record<string,unknown>;
  return row.id===expected.id&&row.vendorId===expected.vendorId&&row.regionCode===expected.regionCode&&isExplicitListingTimeZone(row.timeZone)?row.timeZone:null;
}

/** The scoped listing read already verifies the actor and current server
 * business membership. Delegated staff need not own a VendorAccount. */
export function verifiedScopedListingZone(value:unknown,id:string,regionCode:string):string|null{
  if(!value||typeof value!=='object')return null;
  const row=value as Record<string,unknown>;
  if(typeof row.vendorId!=='string'||!row.vendorId||row.vendorId!==row.vendorId.trim())return null;
  return verifiedListingZone(row,{id,vendorId:row.vendorId,regionCode});
}
