import test from 'node:test';
import assert from 'node:assert/strict';
import { formatBookingReason, formatBookingDisplayAmount, formatBookingDisplayTotal, bookingDisplayBreakdownCurrency } from '../../src/lib/bookingDisplay.ts';

test('booking reasons preserve content and redact the known cleanup marker only',()=>{
  assert.equal(formatBookingReason('[AUDIT_CLEANUP] Conflicting owner self-booking automatically cancelled'),'A conflicting booking by the venue owner was automatically cancelled.');
  assert.equal(formatBookingReason('Guest changed plans'),'Guest changed plans');
  assert.equal(formatBookingReason('[AUDIT_CLEANUP] Other known reason'),'Other known reason');
  assert.equal(formatBookingReason('[REDACTED]'),'[REDACTED]');
  assert.equal(formatBookingReason(),undefined);
});
test('booking display uses checkout-proven exponents and refuses unproven amounts or currencies',()=>{
  assert.match(formatBookingDisplayTotal({currency:'JPY',priceSnapshotMinor:500}), /^JPY .*500$/);
  assert.match(formatBookingDisplayTotal({currency:'KWD',priceSnapshotMinor:500}), /^KWD .*0\.500$/);
  assert.match(formatBookingDisplayTotal({currency:'INR',priceSnapshotMinor:500}), /^INR .*5\.00$/);
  assert.match(formatBookingDisplayTotal({currency:'KWD',priceSnapshotMinor:500,priceBreakdown:{currency:'KWD',travelerPaysMinor:1250}}), /^KWD .*1\.250$/);
  assert.match(formatBookingDisplayTotal({currency:'JPY',priceSnapshotMinor:500,priceBreakdown:{currency:'JPY',travelerPaysMinor:0}}), /^JPY .*0$/);
  assert.match(formatBookingDisplayAmount(-125,'KWD',true), /^−KWD .*0\.125$/);
  for (const currency of [undefined,null,'','ZZZ','inr']) assert.equal(formatBookingDisplayTotal({currency,priceSnapshotMinor:500}),'Unavailable');
  for (const amount of [undefined,null,NaN,Infinity,0.5,-500,Number.MAX_SAFE_INTEGER+1]) assert.equal(formatBookingDisplayTotal({currency:'JPY',priceSnapshotMinor:amount}),'Unavailable');
  assert.equal(formatBookingDisplayTotal({currency:'INR',priceSnapshotMinor:500,priceBreakdown:{currency:'JPY',travelerPaysMinor:500}}),'Unavailable');
  assert.equal(formatBookingDisplayTotal({currency:'INR',priceSnapshotMinor:500,priceBreakdown:{travelerPaysMinor:500}}),'Unavailable');
  assert.equal(bookingDisplayBreakdownCurrency({currency:'INR',priceBreakdown:{currency:'JPY'}}),undefined);
});
