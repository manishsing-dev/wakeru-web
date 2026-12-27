import test from 'node:test';
import assert from 'node:assert/strict';
import { cancellationEvidence,cancellationMessage,isCancelledBooking,isCurrentPendingBooking } from '../../src/lib/bookingCancellation.ts';

test('WAK financial freeze: cancellation requires exact identity and explicit refund evidence',()=>{
  const cancelled={id:'booking',status:'cancelled'};
  const wrap=(extra:Record<string,unknown>)=>({success:true,data:{...cancelled,...extra}});
  assert.equal(cancellationEvidence(wrap({refundStatus:'review_required',refundAmountMinor:null,refundRecord:null}),'booking'),'review_required');
  assert.equal(cancellationEvidence(wrap({refundStatus:'not_applicable',refundAmountMinor:0,refundRecord:null,paymentMode:'PAY_AT_HOST'}),'booking'),'not_applicable');
  assert.equal(cancellationEvidence(wrap({refundStatus:'not_applicable',refundAmountMinor:0,refundRecord:null,paymentMode:'ONLINE_ESCROW'}),'booking'),'unknown');
  assert.equal(cancellationEvidence(wrap({refundStatus:'review_required',refundAmountMinor:0,refundRecord:null}),'booking'),'unknown');
  assert.equal(cancellationEvidence(wrap({refundStatus:'processed',refundAmountMinor:500,refundRecord:{id:'old'}}),'booking'),'unknown');
  assert.equal(cancellationEvidence(wrap({}),'booking'),'unknown');
  assert.equal(cancellationEvidence(wrap({id:'other'}),'booking'),null);
  assert.equal(cancellationEvidence(wrap({status:'pending'}),'booking'),null);
  assert.equal(cancellationEvidence({success:false,data:cancelled},'booking'),null);
  assert.match(cancellationMessage('review_required'),/no refund amount or receipt has been verified/);
  assert.equal(isCurrentPendingBooking({id:'booking',status:'PENDING'},'booking'),true);
  assert.equal(isCurrentPendingBooking({id:'booking',status:'accepted'},'booking'),false);
  assert.equal(isCancelledBooking(cancelled,'other'),false);
});
