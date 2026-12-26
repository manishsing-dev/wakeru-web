import test from 'node:test';
import assert from 'node:assert/strict';
import { exactMcpApproval,isMcpPending,sameMcpApprovalReview,confirmsMcpDecision,mcpApprovalStatusText } from '../../src/lib/mcpApprovalReview.ts';
const approval={id:'fixture',action:'create_trip',targetTripId:null,clientId:'client',clientName:'Fixture',status:'pending',expired:false,expiresAt:'2026-12-31T12:00:00Z',preview:{trip:{title:'fixture'}}};
test('MCP accepts exact route record and live pending state, rejects malformed and changed preview',()=>{
  assert.ok(exactMcpApproval(approval,'fixture'));assert.equal(exactMcpApproval(approval,'other'),null);
  for(const patch of [{clientId:undefined},{preview:[]},{expiresAt:'invalid'},{targetTripId:undefined},{expired:undefined}])
    assert.equal(exactMcpApproval({...approval,...patch},'fixture'),null);
  assert.ok(isMcpPending(approval,Date.parse('2026-12-30')));
  assert.equal(isMcpPending(approval,Date.parse('2027-01-01')),false);
  for(const status of ['approved','executing','executed','partial_failed','denied','cancelled','recovery_required','unknown'])
    assert.equal(isMcpPending({...approval,status},Date.parse('2026-12-30')),false);
  assert.ok(sameMcpApprovalReview(approval,{...approval,status:'approved'}));
  assert.equal(sameMcpApprovalReview(approval,{...approval,preview:{trip:{title:'other'}}}),false);
  assert.equal(confirmsMcpDecision({id:'fixture',status:'approved'},'fixture','approve'),true);
  assert.equal(confirmsMcpDecision({id:'other',status:'approved'},'fixture','approve'),false);
  assert.equal(confirmsMcpDecision({id:'fixture',status:'executed'},'fixture','approve'),false);
});
test('MCP executing/partial/recovery status does not fabricate results or suggest resending',()=>{
  assert.match(mcpApprovalStatusText({...approval,status:'executing'}),/Completed steps are not available here/);
  assert.match(mcpApprovalStatusText({...approval,status:'partial_failed'}),/Saved and failed steps are not verified here.*do not retry/);
  assert.match(mcpApprovalStatusText({...approval,status:'recovery_required'}),/Do not resend/);
  assert.match(mcpApprovalStatusText({...approval,status:'approved'}),/not proof of execution/);
  assert.match(mcpApprovalStatusText({...approval,status:'unknown'}),/unavailable/);
});
