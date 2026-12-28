import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  collectVerifiedLeads,
  contactEmail,
  internationalContactPhone,
  leadInquiry,
  verifiedInboxConversations,
  verifiedLeadPage,
  verifiedLeadUpdate,
  verifiedListingChoices,
} from '../../src/lib/verifiedVendorLeads.ts';

const row = { id: 'lead-1', businessId: 'biz-1', regionCode: 'IN', status: 'NEW', interactionType: 'availability_request',
  createdAt: '2026-12-27T07:00:00Z', travelerName: 'Synthetic guest', travelerEmail: 'guest@example.test',
  travelerContext: { enquiryNote: 'Is a room available?' }, vendorNotes: 'Internal team note' };
const envelope = (data: unknown[], page = 1, limit = 20, total = data.length) => ({
  success: true, data, leads: data, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
});

describe('verified vendor inquiry reads and contact shortcuts', () => {
  it('accepts actual and nested envelopes, known status casings and real availability request context', () => {
    const result = verifiedLeadPage(envelope([row]), 'biz-1', 1, 50, 'IN');
    assert.equal(result.pagination.limit, 20);
    assert.equal(result.data[0].status, 'new');
    assert.equal(result.data[0].interactionType, 'availability_request');
    assert.equal(leadInquiry(result.data[0]), 'Is a room available?');
    assert.equal(leadInquiry({ ...result.data[0], travelerContext: null }), 'No message was included with this inquiry.');
    assert.equal(verifiedLeadPage({ success: true, data: { leads: [row], pagination: envelope([row]).pagination } }, 'biz-1', 1, 20).data.length, 1);
    assert.deepEqual(verifiedLeadPage(envelope([]), 'biz-1', 1, 50).data, []);
  });
  it('rejects false-success, missing metadata, inconsistent aliases and malformed, foreign or unknown records instead of inventing empty totals', () => {
    const valid = envelope([row]);
    for (const bad of [
      { ...valid, success: false }, { success: true, data: [] }, { ...valid, data: null },
      { ...valid, leads: [{ ...row, travelerEmail: 'different@example.test' }] },
      { ...valid, pagination: { ...valid.pagination, total: 2 } },
      { ...valid, pagination: { ...valid.pagination, page: 2 } },
      envelope([{ ...row, status: 'mystery' }]),
      envelope([{ ...row, businessId: 'biz-other' }]),
      envelope([{ ...row, regionCode: 'US' }]),
      envelope([{ ...row, travelerPhone: 1234 }]),
      envelope([row, row]),
    ]) assert.throws(() => verifiedLeadPage(bad, 'biz-1', 1, 50, 'IN'));
  });
  it('collects every verified page, honors a smaller server limit and fails closed on duplicate or changed snapshots', async () => {
    const two = { ...row, id: 'lead-2' };
    const calls: Array<[number, number]> = [];
    const good = await collectVerifiedLeads(async (page, limit) => {
      calls.push([page, limit]);
      return verifiedLeadPage(envelope([page === 1 ? row : two], page, 1, 2), 'biz-1', page, limit, 'IN');
    });
    assert.deepEqual(calls, [[1, 50], [2, 1]]);
    assert.deepEqual(good.items.map(value => value.id), ['lead-1', 'lead-2']);
    assert.equal(good.total, 2);
    await assert.rejects(collectVerifiedLeads(async (page, limit) => verifiedLeadPage(envelope([row], page, 1, 2), 'biz-1', page, limit)));
    await assert.rejects(collectVerifiedLeads(async (page, limit) => verifiedLeadPage(envelope([page === 1 ? row : two], page, 1, page === 1 ? 2 : 3), 'biz-1', page, limit)));
    await assert.rejects(collectVerifiedLeads(async (page, limit) => verifiedLeadPage(envelope([row], page, 1, 2), 'biz-1', page, limit), 1));
  });
  it('acknowledges only the exact status update for the current listing and region', () => {
    const updated = { ...row, status: 'contacted' };
    assert.equal(verifiedLeadUpdate({ success: true, data: updated }, 'biz-1', 'lead-1', 'contacted', 'IN').status, 'contacted');
    for (const bad of [{ success: false, data: updated }, { success: true }, { success: true, data: { ...updated, id: 'other' } }, { success: true, data: { ...updated, businessId: 'other' } }, { success: true, data: { ...updated, status: 'closed' } }]) {
      assert.throws(() => verifiedLeadUpdate(bad, 'biz-1', 'lead-1', 'contacted', 'IN'));
    }
  });
  it('never invents an international prefix or creates mailto header injection shortcuts', () => {
    assert.equal(internationalContactPhone('+91 98765-43210'), '+919876543210');
    assert.equal(internationalContactPhone('9876543210'), undefined);
    assert.equal(internationalContactPhone('+91;command'), undefined);
    assert.equal(contactEmail('guest@example.test'), 'guest@example.test');
    assert.equal(contactEmail('guest@example.test?bcc=someone@other.test'), undefined);
  });
  it('rejects unverified listing choices and private conversation responses', () => {
    const listing = { id: 'biz-1', businessName: 'Synthetic stay', regionCode: 'IN', vendorId: 'vendor-1' };
    assert.equal(verifiedListingChoices({ success: true, data: [listing] }, 'IN', 'vendor-1').length, 1);
    assert.throws(() => verifiedListingChoices({ success: false, data: [] }, 'IN', 'vendor-1'));
    assert.throws(() => verifiedListingChoices({ success: true, data: [{ ...listing, vendorId: 'other' }] }, 'IN', 'vendor-1'));
    const conversation = { id: 'conv-1', businessId: 'biz-1', unreadByVendor: 0, lastMessageAt: null, business: { id: 'biz-1', businessName: 'Synthetic stay' } };
    assert.equal(verifiedInboxConversations({ success: true, data: [conversation] }, 'biz-1', 'IN').length, 1);
    assert.throws(() => verifiedInboxConversations({ success: false, data: [] }, 'biz-1', 'IN'));
    assert.throws(() => verifiedInboxConversations({ success: true, data: [conversation] }, 'biz-2', 'IN'));
    assert.throws(() => verifiedInboxConversations({ success: true, data: [conversation] }, undefined, 'IN', ['biz-other']));
    assert.throws(() => verifiedInboxConversations({ success: true, data: [{ ...conversation, business: { id: 'biz-2' } }] }, 'biz-1', 'IN'));
  });
});

it('WEB-62 UTC follow-up excludes terminal, invalid dates, legacy unknown and verifies exact mutation receipt', async()=>{
  const {validLeadFollowUpDate,matchesLeadFollowUp,verifiedLeadFollowUpUpdate}=await import('../../src/lib/verifiedVendorLeads.ts');
  assert.equal(validLeadFollowUpDate('2024-02-29'),true);
  assert.equal(validLeadFollowUpDate('2026-02-29'),false);
  assert.equal(validLeadFollowUpDate('0000-01-01'),false);
  assert.equal(validLeadFollowUpDate('2026-12-28T00:00:00Z'),false);
  assert.equal(validLeadFollowUpDate(null),true);
  const lead={id:'le-1',businessId:'biz-1',regionCode:'IN',interactionType:'enquiry' as const,status:'new' as const,createdAt:'2026-12-27T00:00:00Z',followUpDate:'2026-12-28'};
  assert.equal(matchesLeadFollowUp(lead,'today','2026-12-28'),true);
  assert.equal(matchesLeadFollowUp(lead,'overdue','2026-12-29'),true);
  assert.equal(matchesLeadFollowUp({...lead,status:'converted'},'overdue','2026-12-29'),false);
  assert.equal(matchesLeadFollowUp({...lead,status:'closed'},'today','2026-12-28'),false);
  assert.equal(matchesLeadFollowUp({...lead,followUpDate:undefined},'today','2026-12-28'),false);
  assert.equal(matchesLeadFollowUp({...lead,followUpDate:null},'overdue','2026-12-29'),false);
  assert.equal(verifiedLeadFollowUpUpdate({success:true,data:lead},'biz-1','le-1','2026-12-28','IN').followUpDate,'2026-12-28');
  assert.equal(verifiedLeadFollowUpUpdate({success:true,data:{...lead,followUpDate:null}},'biz-1','le-1',null,'IN').followUpDate,null);
  for(const data of [{...lead,id:'other'},{...lead,businessId:'other'},{...lead,regionCode:'US'},{...lead,followUpDate:undefined},{...lead,followUpDate:'2026-12-30'},{...lead,status:'closed'}]) assert.throws(()=>verifiedLeadFollowUpUpdate({success:true,data},'biz-1','le-1','2026-12-28','IN'));
});

it('WEB-62 lead page rejects malformed dates and conflicting alias date receipts',()=>{
  const lead={id:'le-1',businessId:'biz-1',regionCode:'IN',interactionType:'enquiry',status:'new',createdAt:'2026-12-27T00:00:00Z',followUpDate:'2026-12-28'}, pagination={page:1,limit:50,total:1,totalPages:1};
  assert.throws(()=>verifiedLeadPage({success:true,data:[{...lead,followUpDate:'2026-02-30'}],pagination},'biz-1',1,50,'IN'));
  for(const different of [undefined,null,'2026-12-29']) assert.throws(()=>verifiedLeadPage({success:true,data:[lead],leads:[{...lead,followUpDate:different}],pagination},'biz-1',1,50,'IN'));
});
