export type CancellationEvidence = 'review_required' | 'not_applicable' | 'unknown';

function record(value:unknown):Record<string,unknown>|null {
  return value!==null&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:null;
}

export function isCurrentPendingBooking(value:unknown, id:string):boolean {
  const row=record(value);
  return Boolean(row&&row.id===id&&['pending','requested'].includes(String(row.status).toLowerCase()));
}

export function isCancelledBooking(value:unknown,id:string):boolean {
  const row=record(value);
  return Boolean(row&&row.id===id&&['cancelled','canceled'].includes(String(row.status).toLowerCase()));
}

/** Only the exact cancellation response can establish the server's refund review result.
 * A cancellation, local ledger entry or policy percentage is not a refund receipt. */
export function cancellationEvidence(value:unknown,id:string):CancellationEvidence|null {
  const root=record(value),row=record(root?.data);
  if(root?.success!==true||!isCancelledBooking(row,id)||!row)return null;
  if(row.refundRecord!==null)return 'unknown';
  if(row.refundStatus==='review_required'&&row.refundAmountMinor===null)return 'review_required';
  if(row.refundStatus==='not_applicable'&&row.refundAmountMinor===0&&row.paymentMode==='PAY_AT_HOST')return 'not_applicable';
  return 'unknown';
}

export function cancellationMessage(evidence:CancellationEvidence):string {
  if(evidence==='not_applicable')return 'The server recorded no applicable provider refund for this pay-at-host cancellation.';
  if(evidence==='review_required')return 'Refund requires review; no refund amount or receipt has been verified.';
  return 'Refund status is unavailable; cancellation does not confirm a refund.';
}
