import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildExpenseSplitPayload,
  isExactSplitBalanced,
  isPercentageSplitBalanced,
  validateExpenseFormState,
} from '../../src/components/expenses/expenseFormValidation.ts';

test('WAK-23 validation allows valid 70/30 split and rejects unbalanced percentages cleanly', () => {
  const validBlockers = validateExpenseFormState({
    selectedTripId: 'trip_pg_links',
    parsedAmount: 900,
    title: 'Airport Cab',
    stopsCount: 1,
    effectiveStopId: 'stop_1',
    splitMethod: 'percentage',
    equalMemberIds: ['usr_manish', 'usr_friend'],
    totalPercent: 100,
    totalExact: 0,
    totalShares: 2,
  });
  assert.deepEqual(validBlockers, []);

  assert.equal(isPercentageSplitBalanced(100), true);
  assert.equal(isPercentageSplitBalanced(100.03), false);
  assert.equal(isExactSplitBalanced(900, 900), true);
  assert.equal(isExactSplitBalanced(900, 899.97), false);

  const missingTitleBlockers = validateExpenseFormState({
    selectedTripId: 'trip_pg_links',
    parsedAmount: 900,
    title: '   ',
    stopsCount: 1,
    effectiveStopId: 'stop_1',
    splitMethod: 'percentage',
    equalMemberIds: ['usr_manish', 'usr_friend'],
    totalPercent: 100,
    totalExact: 0,
    totalShares: 2,
  });
  assert.equal(missingTitleBlockers.length, 1);
  assert.equal(missingTitleBlockers[0].field, 'title');
  assert.equal(missingTitleBlockers[0].step, 0);
});

test('WAK-23 payload builder omits zero-percentage and zero-share members to satisfy backend positive() schema', () => {
  const pctPayload = buildExpenseSplitPayload({
    splitMethod: 'percentage',
    equalMemberIds: ['u1', 'u2', 'u3'],
    activeMembers: [
      { userId: 'u1', displayName: 'Alice' },
      { userId: 'u2', displayName: 'Bob' },
      { userId: 'u3', displayName: 'Charlie' },
    ],
    percentageByMember: { u1: '70', u2: '30', u3: '0' },
    exactByMember: {},
    sharesByMember: {},
  });

  assert.deepEqual(pctPayload, {
    method: 'percentage',
    members: [
      { userId: 'u1', displayName: 'Alice', percentage: 70 },
      { userId: 'u2', displayName: 'Bob', percentage: 30 },
    ],
  });

  const sharesPayload = buildExpenseSplitPayload({
    splitMethod: 'shares',
    equalMemberIds: [],
    activeMembers: [
      { userId: 'u1', displayName: 'Alice' },
      { userId: 'u2', displayName: 'Bob' },
    ],
    percentageByMember: {},
    exactByMember: {},
    sharesByMember: { u1: '2', u2: '0' },
  });

  assert.deepEqual(sharesPayload, {
    method: 'shares',
    members: [{ userId: 'u1', displayName: 'Alice', shares: 2 }],
  });
});
