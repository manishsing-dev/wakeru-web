export type InboxScope = { userId: string; region: string; revision: number };
export type InboxReview = { id: string; tripId: string; updatedAt: string; scope: InboxScope };

type RecordValue = Record<string, unknown>;
function object(value: unknown): RecordValue | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as RecordValue : null;
}
export function inboxId(value: unknown): string | null {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value) ? value : null;
}
export function inboxTripId(value: unknown): string | null {
  if (typeof value === 'string') return inboxId(value);
  const row=object(value);
  const id=inboxId(row?._id ?? row?.id);
  return id && (row?.id === undefined || row.id === id) && (row?._id === undefined || row._id === id) ? id : null;
}
function updatedAt(value: unknown): string | null {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) return null;
  return new Date(value).toISOString();
}
export function sameInboxScope(a: InboxScope, b: InboxScope): boolean {
  return a.userId !== 'anon' && a.userId === b.userId && a.region === b.region && a.revision === b.revision;
}
export function reviewInboxRow(row: unknown, scope: InboxScope): InboxReview | null {
  const item=object(row);
  const id=inboxId(item?._id ?? item?.id), tripId=inboxTripId(item?.tripId), time=updatedAt(item?.updatedAt);
  if (!item || !id || !tripId || !time || item.status !== 'pending' ||
      (item.id !== undefined && item.id !== id) || (item._id !== undefined && item._id !== id)) return null;
  return {id,tripId,updatedAt:time,scope};
}
function pick(row: RecordValue, fields: readonly string[]): RecordValue {
  const out:RecordValue={};
  for(const field of fields){const v=row[field];if(v===null||typeof v==='string'||typeof v==='number'||typeof v==='boolean')out[field]=v;}
  return out;
}
function inboxProjection(value:unknown):RecordValue {
  const row=object(value)!;
  const out=pick(row,['_id','id','tripTitle','fromUserId','fromName','toUserId','toName','userId','userName','photoURL','status','message','createdAt','updatedAt','respondedAt','expiresAt']);
  const trip=object(row.tripId);
  out.tripId=trip?pick(trip,['_id','id','title','name','destination','description','coverImage','startDate','endDate','status']):row.tripId;
  for(const key of ['fromUser','toUser','user']){
    const profile=object(row[key]);
    if(profile)out[key]=pick(profile,['_id','id','displayName','name','photoURL']);
  }
  return out;
}
export function readInboxRows<T>(raw: unknown, key: 'invitations' | 'requests', scope: InboxScope, requestedTripId?: string): T[] {
  const root=object(raw), data=object(root?.data);
  if (root?.success !== true || !data || !Array.isArray(data[key])) throw new Error('Current collaboration inbox unavailable.');
  const rows=data[key] as unknown[], ids=new Set<string>();
  if (data.count !== undefined && (typeof data.count !== 'number' || data.count !== rows.length)) throw new Error('Incomplete collaboration inbox.');
  for(const row of rows){
    const review=reviewInboxRow(row,scope);
    if(!review || ids.has(review.id) || (requestedTripId && review.tripId !== requestedTripId)) throw new Error('Current collaboration inbox unavailable.');
    ids.add(review.id);
  }
  return rows.map(inboxProjection) as unknown as T[];
}
export function readInvitationDetail<T>(raw: unknown, invitationId: string): T {
  const root=object(raw), data=object(root?.data), row=object(data?.invitation);
  if (root?.success !== true || !row || inboxId(row._id ?? row.id) !== invitationId ||
      !inboxTripId(row.tripId) || (row.id !== undefined && row.id !== invitationId) ||
      !['pending','accepted','declined','expired','cancelled'].includes(String(row.status))) throw new Error('Invitation unavailable.');
  return inboxProjection(row) as unknown as T;
}
export function verifyFreshInvitation(row: unknown, review: InboxReview, currentScope: InboxScope): InboxReview {
  const fresh=reviewInboxRow(row,currentScope);
  if(!fresh || !sameInboxScope(review.scope,currentScope) || fresh.id!==review.id ||
      fresh.tripId!==review.tripId || fresh.updatedAt!==review.updatedAt) throw new Error('Invitation changed. Refresh and review it again.');
  return fresh;
}
export function assertDecisionReceipt(raw: unknown, acceptedTripId?: string): void {
  const response=object(raw);
  if(response?.success !== true) throw new Error('The server did not confirm the decision. Refresh before retrying.');
  if(acceptedTripId){
    const data=object(response.data), trip=object(data?.trip);
    const candidates=[data?.tripId,trip?._id,trip?.id].filter(v=>v!==undefined);
    if(!candidates.length || candidates.some(id=>id!==acceptedTripId)) throw new Error('The server did not confirm the reviewed trip. Refresh before retrying.');
  }
}
