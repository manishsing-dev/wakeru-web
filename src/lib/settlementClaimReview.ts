/** A modern claim ID (or explicit null for a reviewed legacy transaction) must
 * be supplied by the authoritative transaction snapshot, never guessed. */
export function isModernClaimId(value: unknown): value is string {
  return typeof value === 'string' && /^claim_[A-Za-z0-9_-]+$/.test(value);
}
export function reviewedClaimId(transaction: unknown): string | null | undefined {
  const tx=record(transaction);
  if(!tx || !Object.prototype.hasOwnProperty.call(tx,'claimId'))return undefined;
  return tx.claimId===null ? null : isModernClaimId(tx.claimId) ? tx.claimId : undefined;
}

function record(value:unknown):Record<string,unknown>|null {
  return value && typeof value==='object' && !Array.isArray(value) ? value as Record<string,unknown> : null;
}

export function isExactSettlementParticipant(transaction:unknown,actorIds:ReadonlySet<string>):boolean {
  const tx=record(transaction);
  return Boolean(tx&&[tx.from,tx.to].some(id=>typeof id==='string'&&actorIds.has(id)));
}

/** A claim withdrawal belongs solely to the payer. A claim-free dispute
 * can still be cleared by either exact participant. Unknown claim state is
 * not authority for a recipient to clear a dispute; the payer may see a disabled review action. */
export function isExactReversalActor(transaction:unknown,actorIds:ReadonlySet<string>):boolean {
  const tx=record(transaction);
  if(!tx || !isExactSettlementParticipant(tx,actorIds))return false;
  const status=typeof tx.status==='string'?tx.status.toLowerCase():'';
  const claimId=reviewedClaimId(tx);
  if(status!=='initiated'&&status!=='disputed')return false;
  if(typeof tx.from==='string'&&actorIds.has(tx.from))return true;
  return status==='disputed'&&claimId===null;
}

export interface ReversalReview {
  tripId:string;
  transactionId:string;
  claimId:string|null;
  version:number;
}

export function reviewSettlementReversal(
  transaction:unknown,
  actorIds:ReadonlySet<string>,
  tripId:string,
  snapshotTripId:unknown,
):ReversalReview|null {
  const tx=record(transaction);
  if (!tx || !tripId || snapshotTripId!==tripId || !isExactReversalActor(tx,actorIds)) return null;
  const id=tx._id;
  const version=tx.version;
  const status=typeof tx.status==='string'?tx.status.toLowerCase():'';
  const claimId=reviewedClaimId(tx);
  if(typeof id!=='string'||!id.trim()||typeof version!=='number'||!Number.isSafeInteger(version)||version<1||
    (status!=='initiated'&&status!=='disputed')||claimId===undefined)return null;
  return {tripId,transactionId:id,claimId,version};
}

/** A malformed or legacy response cannot prove that this exact claim closed. */
export function confirmsReviewedReversal(value:unknown,review:ReversalReview):boolean {
  const data=record(value),tx=record(data?.transaction),settlement=record(data?.settlement);
  return Boolean(data&&tx&&settlement&&Object.prototype.hasOwnProperty.call(data,'closedClaimId')&&
    data.closedClaimId===review.claimId && (tx._id||tx.id)===review.transactionId &&
    settlement.tripId===review.tripId && typeof tx.status==='string'&&tx.status.toLowerCase()==='pending');
}

export interface ReversalReceipt {fingerprint:string;key:string}
/** Mounted-review retry only; no financial identity or receipt is persisted to storage. */
export function reversalReceipt(
  previous:ReversalReceipt|null,
  scope:{userId:string;region:string},
  review:ReversalReview,
  createUuid:()=>string|undefined,
):ReversalReceipt|null {
  const fingerprint=JSON.stringify([scope.userId,scope.region,review.tripId,review.transactionId,review.claimId,review.version]);
  if(previous?.fingerprint===fingerprint)return previous;
  const key=createUuid();
  return typeof key==='string'&&/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(key)?{fingerprint,key}:null;
}
