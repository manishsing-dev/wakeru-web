import test from 'node:test';
import assert from 'node:assert/strict';
import { isOutstandingSettlement, isVerifiedSettlementCsvExport, isVerifiedSettlementJsonExport, reviewedSettlementStatus, settlementStatusSnapshot } from '../../src/lib/settlementStatusSnapshot.ts';

const statuses=['pending','initiated','confirmed','disputed','rejected'];
const mixed=statuses.map((status,index)=>({from:'Fixture, "A"',to:'Fixture B',amount:(index+1)*10.25,currency:'INR',status,upiLink:null}));
function payload(rows= mixed){
  const c=settlementStatusSnapshot(rows);
  return {success:true,data:{tripName:'Fixture journey',baseCurrency:'INR',calculatedAt:'2026-12-27T00:00:00Z',transactions:rows,
    summary:{totalTransactions:rows.length,totalAmount:rows.reduce((sum,row)=>sum+row.amount,0),pendingCount:c.pending,initiatedCount:c.initiated,confirmedCount:c.confirmed,disputedCount:c.disputed,rejectedCount:c.rejected,isFullySettled:c.isFullySettled}}};
}

test('WAKSETEXPORT mutually exclusive backend known statuses, unknown never pending, outstanding only verified open rows',()=>{
  assert.deepEqual(settlementStatusSnapshot(mixed),{pending:1,initiated:1,confirmed:1,disputed:1,rejected:1,unknown:0,total:5,outstanding:4,isFullySettled:false});
  const mixedLegacy=[...mixed,{status:undefined},{status:'legacy'},{status:'PENDING'}];
  const c=settlementStatusSnapshot(mixedLegacy);
  assert.equal(c.pending,1);assert.equal(c.unknown,3);assert.equal(c.outstanding,4);
  assert.equal(c.total,c.pending+c.initiated+c.confirmed+c.disputed+c.rejected+c.unknown);
  assert.equal(reviewedSettlementStatus(undefined),'unknown');
  assert.equal(isOutstandingSettlement('rejected'),true);
  assert.equal(isOutstandingSettlement('disputed'),true);
  assert.equal(isOutstandingSettlement('confirmed'),false);
  assert.equal(isOutstandingSettlement(undefined),false);
  assert.equal(settlementStatusSnapshot([]).isFullySettled,false);
  assert.equal(settlementStatusSnapshot([{status:'confirmed'}]).isFullySettled,true);
});

test('WAKSETEXPORT exact JSON summary and status rows preserved, old missing counts and non-null private links rejected',()=>{
  const response=payload();const original=JSON.stringify(response);
  assert.equal(isVerifiedSettlementJsonExport(response),true);
  assert.equal(JSON.stringify(response),original);
  assert.equal(isVerifiedSettlementJsonExport(payload([])),true);
  assert.equal(isVerifiedSettlementJsonExport(payload([mixed[2]])),true);
  const old=structuredClone(response);delete (old.data.summary as Partial<typeof old.data.summary>).initiatedCount;
  assert.equal(isVerifiedSettlementJsonExport(old),false);
  const badCount=structuredClone(response);badCount.data.summary.rejectedCount=0;
  assert.equal(isVerifiedSettlementJsonExport(badCount),false);
  assert.equal(isVerifiedSettlementJsonExport(payload([...mixed,{...mixed[0],status:'legacy'}])),false);
  assert.equal(isVerifiedSettlementJsonExport({...response,data:{...response.data,transactions:[{...mixed[0],upiLink:'fixture-unsafe-nonempty'}]}}),false);
  assert.equal(isVerifiedSettlementJsonExport({...response,data:{...response.data,transactions:mixed.map(row=>({...row,privateField:'synthetic'}))}}),false);
  assert.equal(isVerifiedSettlementJsonExport({...response,data:{...response.data,transactions:mixed.map(row=>({...row,currency:'USD'}))}}),false);
});

test('WAKSETEXPORT CSV exact quoted names and statuses; preserve bytes, reject unknown, malformed or nonempty link',()=>{
  const header='From,To,Amount,Currency,Status,UPI Link\n';
  const csv=header+statuses.map((s,i)=>`"Fixture, ""A""","Fixture B",${(i+1)*10.25},"INR","${s}",""`).join('\n');
  assert.equal(isVerifiedSettlementCsvExport(csv),true);
  assert.equal(isVerifiedSettlementCsvExport(header),true);
  assert.equal(isVerifiedSettlementCsvExport(csv.replace('"pending",""','"pending","fixture-unsafe-nonempty"')),false);
  assert.equal(isVerifiedSettlementCsvExport(csv.replace('"rejected"','"legacy"')),false);
  assert.equal(isVerifiedSettlementCsvExport(csv.replace('"INR"','"USD"')),false);
  assert.equal(isVerifiedSettlementCsvExport(csv.replace('"Fixture, ""A"""','"unterminated')),false);
  assert.equal(isVerifiedSettlementCsvExport(csv.replace('From,To','"From,To"')),false);
});
