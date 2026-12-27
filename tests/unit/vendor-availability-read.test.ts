import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  dateOnly, isScopedOverride, isScopedService, isScopedSlot, validateSlotDraft, verifiedRows,
} from '../../src/features/vendor/vendorAvailabilityRead.ts';

const envelope = (data: unknown) => ({ success: true, data });
const service = { id: 's1', businessId: 'b1', serviceName: 'Guided walk' };
const rule = { id: 'r1', businessId: 'b1', serviceId: 's1', startDate: '2027-01-20', endDate: '2027-01-21', isBlocked: false, priceOverrideMinor: 1234 };
const slot = { id: 'slot1', serviceId: 's1', slotDate: '2027-01-20', startTime: '09:00', endTime: '11:00', totalSeats: 8, availableSeats: 8 };

describe('verified vendor schedule and slot drafts', () => {
  it('accepts only a successful array and distinguishes an empty schedule from failure', () => {
    const proof = (r: Record<string, unknown>) => isScopedService(r, 'b1');
    assert.deepEqual(verifiedRows(envelope([]), proof), []);
    assert.deepEqual(verifiedRows(envelope([service]), proof), [service]);
    for (const bad of [{ success: false, data: [] }, { data: [] }, envelope(null), envelope({}), envelope([service, service]), envelope([{ ...service, businessId: 'b2' }]), envelope([null])]) {
      assert.throws(() => verifiedRows(bad, proof));
    }
  });
  it('rejects malformed and cross-business date ranges before display or conflict calculations', () => {
    const proof = (r: Record<string, unknown>) => isScopedOverride(r, 'b1');
    assert.deepEqual(verifiedRows(envelope([rule]), proof), [rule]);
    for (const bad of [
      { ...rule, startDate: '2027-02-30' },
      { ...rule, endDate: '2027-01-20' },
      { ...rule, priceOverrideMinor: -1 },
      { ...rule, businessId: 'b2' },
    ]) assert.throws(() => verifiedRows(envelope([bad]), proof));
    assert.equal(dateOnly('2028-02-29T00:00:00.000Z'), '2028-02-29');
    assert.equal(dateOnly('2027-02-29'), null);
  });
  it('blocks unknown slot responses, duplicate ids, and mismatched service scope', () => {
    const proof = (r: Record<string, unknown>) => isScopedSlot(r, 's1');
    assert.deepEqual(verifiedRows(envelope([slot]), proof), [slot]);
    for (const bad of [envelope([{ ...slot, serviceId: 's2' }]), envelope([slot, slot]), envelope([{ ...slot, availableSeats: '8' }]), { success: false, data: [] }]) {
      assert.throws(() => verifiedRows(bad, proof));
    }
  });
  it('does not coerce invalid date, reversed time, fractional or out-of-range seats into a valid slot', () => {
    for (const [date, start, end, seats] of [
      ['2027-02-30','09:00','11:00','8'], ['2027-01-20','24:61','11:00','8'],
      ['2027-01-20','09:00','08:00','8'], ['2027-01-20','09:00','09:00','8'],
      ['2027-01-20','09:00','11:00',''], ['2027-01-20','09:00','11:00','0'],
      ['2027-01-20','09:00','11:00','2.5'], ['2027-01-20','09:00','11:00','1001'],
    ]) assert.equal(validateSlotDraft(date,start,end,seats).ok,false);
    assert.deepEqual(validateSlotDraft('2027-01-20','09:00','11:00','1000'), {
      ok:true, slot:{slotDate:'2027-01-20',startTime:'09:00',endTime:'11:00',totalSeats:1000,isBlocked:false},
    });
    assert.equal(validateSlotDraft('2027-01-20','09:00','','1').ok,true);
  });
});
