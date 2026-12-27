export interface ApprovalRecord {
  id:string; action:string; targetTripId:string|null; clientId:string; clientName:string;
  connectionNickname?:string|null; status:string; expired:boolean; expiresAt:string; preview:Record<string,unknown>;
}
function record(value:unknown):Record<string,unknown>|null {
  return value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:null;
}
/** Only the current authorized route record, not an unrelated or malformed response. */
export function exactMcpApproval(value:unknown,approvalId:string):ApprovalRecord|null{
  const row=record(value);
  if(!approvalId||!row||row.id!==approvalId||typeof row.action!=='string'||!row.action.trim()||
    typeof row.clientId!=='string'||!row.clientId||typeof row.clientName!=='string'||
    typeof row.status!=='string'||typeof row.expired!=='boolean'||typeof row.expiresAt!=='string'||
    !Number.isFinite(Date.parse(row.expiresAt))||!record(row.preview)||
    (row.targetTripId!==null&&typeof row.targetTripId!=='string'))return null;
  return row as unknown as ApprovalRecord;
}
export function isMcpPending(record:ApprovalRecord|null,now=Date.now()):record is ApprovalRecord{
  return Boolean(record&&record.status==='pending'&&!record.expired&&Date.parse(record.expiresAt)>now);
}
export function sameMcpApprovalReview(a:ApprovalRecord,b:ApprovalRecord):boolean{
  return a.id===b.id&&a.action===b.action&&a.targetTripId===b.targetTripId&&a.clientId===b.clientId&&JSON.stringify(a.preview)===JSON.stringify(b.preview);
}
export function confirmsMcpDecision(value:unknown,approvalId:string,decision:'approve'|'deny'):boolean {
  const row=record(value);
  return Boolean(row&&row.id===approvalId&&row.status===(decision==='approve'?'approved':'denied'));
}
export function mcpApprovalStatusText(row:ApprovalRecord,now=Date.now()):string{
  if(row.status==='pending'&&!isMcpPending(row,now))return 'This approval has expired. Request a new approval if needed.';
  switch(row.status){
    case 'approved':return 'Approved. Return to your AI assistant to complete execution; approval is not proof of execution.';
    case 'executing':return 'Execution is in progress or awaiting status confirmation. Completed steps are not available here. Refresh status; do not resend the request.';
    case 'executed':return 'The server reports this action has executed. Review the saved trip before requesting more changes.';
    case 'partial_failed':return 'The server reports a partial failure. Saved and failed steps are not verified here. Inspect your saved trip before requesting a new approval for remaining work; do not retry the original request.';
    case 'recovery_required':return 'Recovery review is required. Saved steps are not verified here. Inspect the trip before requesting a new approval for any missing work. Do not resend this request.';
    case 'denied':return 'This approval was denied.';
    case 'cancelled':return 'This approval was cancelled because its OAuth grant was revoked.';
    case 'pending':return 'Review the exact action before deciding.';
    default:return 'Approval status is unavailable. Refresh before taking any action.';
  }
}
