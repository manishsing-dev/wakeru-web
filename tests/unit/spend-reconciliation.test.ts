import assert from 'node:assert/strict';
import test from 'node:test';
import {
  parseSpendReconciliation, formatReconciliationMinor, buildReconciliationReportLines,
} from '../../src/lib/spendReconciliation.ts';

const total = {grossMinor:'100000',approvedAdjustmentMinor:'-10000',netMinor:'90000',originalExpenseCount:1};
const fixture = {
  basis:'shared_nonarchived',currency:'INR',baseExponent:2,status:'verified',...total,
  approvedCorrectionCount:1,adjustmentRecordCount:3,categories:[{category:'food',...total}],stops:[{stopId:'fixture-id',...total}],
  legacyComparison:'matches_gross',warningCodes:['LEGACY_TOTAL_IS_GROSS'],
};
test('WAK-FIN-RECON-001 exact approved negative correction, reimbursement row count distinct from spend', ()=>{
  const parsed=parseSpendReconciliation({...fixture,reason:'PRIVATE-REASON',approvals:['PRIVATE-MEMBER']});
  assert.ok(parsed);
  const text=buildReconciliationReportLines({status:'ready',reconciliation:parsed},[{_id:'fixture-id',name:'Fixture stop'}]).join('\n');
  assert.match(text,/Gross recorded spend: ₹1,000\.00/);
  assert.match(text,/Approved signed adjustments: -₹100\.00/);
  assert.match(text,/Net approved spend: ₹900\.00/);
  assert.match(text,/Original expenses: 1/);
  assert.match(text,/Approved corrections: 1/);
  assert.match(text,/Adjustment ledger records: 3/);
  assert.match(text,/previously reported trip total matches gross, not adjusted net/);
  assert.match(text,/Fixture stop\s*: gross ₹1,000\.00, adjustment -₹100\.00, net ₹900\.00/);
  assert.doesNotMatch(JSON.stringify(parsed),/PRIVATE-REASON|PRIVATE-MEMBER/);
  assert.doesNotMatch(text,/fixture-id|PRIVATE-REASON|PRIVATE-MEMBER/);
});
test('WAK-FIN-RECON-001 positive, no adjustment and no spend are verified only using exact projection', ()=>{
  for(const [adjustment,net,count,records,comparison] of [
    ['10000','110000',1,1,'matches_net'],['0','100000',0,0,'matches_both'],
  ] as const){
    const group={...total,approvedAdjustmentMinor:adjustment,netMinor:net};
    const data=parseSpendReconciliation({...fixture,...group,approvedCorrectionCount:count,adjustmentRecordCount:records,
      categories:[{category:'food',...group}],stops:[{stopId:'fixture-id',...group}],legacyComparison:comparison,warningCodes:[]});
    assert.ok(data);
    const text=buildReconciliationReportLines({status:'ready',reconciliation:data}).join('\n');
    assert.match(text,/Net approved spend: ₹(?:1,100|1,000)\.00/);
    if(adjustment==='10000')assert.match(text,/Approved signed adjustments: \+₹100\.00/);
    else assert.match(text,/Approved signed adjustments: ₹0\.00/);
  }
  const zero=parseSpendReconciliation({...fixture,grossMinor:'0',approvedAdjustmentMinor:'0',netMinor:'0',
    originalExpenseCount:0,approvedCorrectionCount:0,adjustmentRecordCount:0,categories:[],stops:[],legacyComparison:'matches_both',warningCodes:[]});
  assert.ok(zero);
  assert.match(buildReconciliationReportLines({status:'ready',reconciliation:zero}).join('\n'),/Net approved spend: ₹0\.00/);
});
test('WAK-FIN-RECON-001 unknown correction vs failed or malformed response never fabricates net',()=>{
  const unknown={...total,approvedAdjustmentMinor:null,netMinor:null};
  const report=parseSpendReconciliation({...fixture,status:'unreconciled',...unknown,approvedCorrectionCount:null,adjustmentRecordCount:null,
    categories:[{category:'food',...unknown}],stops:[{stopId:'fixture-id',...unknown}],legacyComparison:'differs',warningCodes:['UNEXPLAINED_LEGACY_TOTAL']});
  assert.ok(report);
  const text=buildReconciliationReportLines({status:'ready',reconciliation:report}).join('\n');
  assert.match(text,/Gross recorded spend: ₹1,000\.00/);
  assert.match(text,/Net approved spend: Unavailable/);
  assert.match(text,/no missing correction or refund is inferred/);
  assert.doesNotMatch(text,/₹900|Category breakdown/);
  assert.equal(parseSpendReconciliation({...fixture,netMinor:'92500'}),null);
  assert.equal(parseSpendReconciliation({...fixture,categories:[]}),null);
  assert.equal(parseSpendReconciliation({...fixture,approvedAdjustmentMinor:-10000}),null);
  assert.equal(parseSpendReconciliation({}),null);
  for(const status of ['loading','unavailable'] as const) assert.doesNotMatch(buildReconciliationReportLines({status}).join('\n'),/₹0\.00|₹900/);
});
test('WAK-FIN-RECON-001 base exponent and beyond safe integer minor amounts are exact',()=>{
  assert.equal(formatReconciliationMinor('9007199254740993123','USD',2),'$90,071,992,547,409,931.23');
  assert.equal(formatReconciliationMinor('-1000','JPY',0),'-¥1,000');
  assert.match(formatReconciliationMinor('1234','KWD',3),/1\.234/);
  assert.equal(formatReconciliationMinor(null,'INR',2),'Unavailable');
  assert.equal(formatReconciliationMinor('0','INR',2),'₹0.00');
});

test('WAK-FIN-RECON-001 separate verified stop groups reconcile to exact base currency without inventing group totals',()=>{
  const first={grossMinor:'50000',approvedAdjustmentMinor:'-5000',netMinor:'45000',originalExpenseCount:1};
  const second={grossMinor:'25000',approvedAdjustmentMinor:'-2500',netMinor:'22500',originalExpenseCount:1};
  const parsed=parseSpendReconciliation({...fixture,grossMinor:'75000',approvedAdjustmentMinor:'-7500',netMinor:'67500',originalExpenseCount:2,
    approvedCorrectionCount:2,adjustmentRecordCount:6,categories:[{category:'food',...first},{category:'transport',...second}],
    stops:[{stopId:'stop-a',...first},{stopId:'stop-b',...second}]});
  assert.ok(parsed);
  const text=buildReconciliationReportLines({status:'ready',reconciliation:parsed},[{_id:'stop-a',name:'Same'},{_id:'stop-b',name:'Same'}]).join('\n');
  assert.match(text,/Net approved spend: ₹675\.00/);
  assert.match(text,/Same \(stop 1\): gross ₹500\.00, adjustment -₹50\.00, net ₹450\.00/);
  assert.match(text,/Same \(stop 2\): gross ₹250\.00, adjustment -₹25\.00, net ₹225\.00/);
  assert.equal(parseSpendReconciliation({...parsed,stops:[{stopId:'stop-a',...first}]}),null);
});
