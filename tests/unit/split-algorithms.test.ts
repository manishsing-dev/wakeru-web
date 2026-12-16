import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateExpenseSplitsMinor,
  calculateItemizedSplits,
  createMoney,
  getExpenseSplitPresentation,
  simplifyDebtsNative,
  splitByPercentage,
  splitByShares,
  splitEqual,
  toMajorUnits,
  toMinorUnits,
  validateSplitInputs,
} from '../../src/lib/money.ts';

const members = [
  { userId: 'u1', displayName: 'Alice' },
  { userId: 'u2', displayName: 'Bob' },
  { userId: 'u3', displayName: 'Charlie' },
];

test('native money conversions preserve integer minor-unit behavior', () => {
  assert.equal(toMinorUnits(1250.5, 'INR'), 125050);
  assert.equal(toMinorUnits('1,250.50', 'INR'), 125050);
  assert.equal(toMinorUnits(1.14, 'INR'), 114);
  assert.equal(toMinorUnits(1.1234, 'INR'), 112);
  assert.equal(toMinorUnits(500.9, 'JPY'), 501);
  assert.equal(toMinorUnits('1.500', 'KWD'), 1500);
  assert.equal(toMajorUnits(125050, 'INR'), 1250.5);
  assert.deepEqual(createMoney('50.00', 'usd'), { amountMinor: 5000, currency: 'USD' });
});

test('expense split presentation reads backend local amounts and display names', () => {
  assert.deepEqual(
    getExpenseSplitPresentation(
      { displayName: 'Bhavesh', amountLocal: 2500, amountBase: 2500 },
      0,
    ),
    { name: 'Bhavesh', amount: 2500 },
  );
  assert.deepEqual(
    getExpenseSplitPresentation({ userName: 'Manish', amount: 1800 }, 1),
    { name: 'Manish', amount: 1800 },
  );
  assert.deepEqual(getExpenseSplitPresentation({}, 1), {
    name: 'Participant 2',
    amount: 0,
  });
});

test('native equal split vector allocates the remainder to the first participant', () => {
  const splits = calculateExpenseSplitsMinor({
    amountLocal: 100,
    exchangeRate: 1,
    splitMethod: 'equal',
    payerId: 'u1',
    memberIds: members.map((member) => member.userId),
    allTripMembers: members,
  });

  assert.deepEqual(splits.map((split) => split.amountLocalMinor), [3334, 3333, 3333]);
  assert.deepEqual(splits.map((split) => split.amountBaseMinor), [3334, 3333, 3333]);
  assert.deepEqual(splits.map((split) => split.isPaid), [true, false, false]);
});

test('equal split distributes integer remainders for 3, 7, and 9 members', () => {
  const expected = [
    { count: 3, amounts: [3334, 3333, 3333] },
    { count: 7, amounts: [1429, 1429, 1429, 1429, 1428, 1428, 1428] },
    { count: 9, amounts: [1112, 1111, 1111, 1111, 1111, 1111, 1111, 1111, 1111] },
  ];

  for (const { count, amounts } of expected) {
    const shares = splitEqual(10000, Array.from({ length: count }, (_, index) => ({
      userId: `u${index + 1}`,
      displayName: `Member ${index + 1}`,
    })));
    assert.deepEqual(shares.map((share) => share.amountMinor), amounts);
    assert.equal(shares.reduce((sum, share) => sum + share.amountMinor, 0), 10000);
  }
});

test('percentage and shares utilities allocate remainders without money loss', () => {
  const percentageShares = splitByPercentage(10001, [
    { ...members[0], percentage: 33 },
    { ...members[1], percentage: 33 },
    { ...members[2], percentage: 34 },
  ]);
  assert.equal(percentageShares.reduce((sum, share) => sum + share.amountMinor, 0), 10001);

  const ratioShares = splitByShares(10001, [
    { ...members[0], shares: 1 },
    { ...members[1], shares: 1 },
    { ...members[2], shares: 1 },
  ]);
  assert.equal(ratioShares.reduce((sum, share) => sum + share.amountMinor, 0), 10001);
});

test('native split validation rejects percentages that do not total 100', () => {
  const result = validateSplitInputs({
    amountLocal: 100,
    splitMethod: 'percentage',
    members: [
      { userId: 'u1', displayName: 'Alice', percentage: 60 },
      { userId: 'u2', displayName: 'Bob', percentage: 30 },
    ],
  });
  assert.deepEqual(result, {
    isValid: false,
    error: 'Percentages must add up to 100% (currently 90%).',
  });
});

test('exact split validation rejects a one-minor-unit mismatch like the backend', () => {
  const valid = validateSplitInputs({
    amountLocal: 100,
    splitMethod: 'exact',
    members: [
      { userId: 'u1', displayName: 'Alice', amountLocal: 50 },
      { userId: 'u2', displayName: 'Bob', amountLocal: 50 },
    ],
  });
  const invalid = validateSplitInputs({
    amountLocal: 100,
    splitMethod: 'exact',
    members: [
      { userId: 'u1', displayName: 'Alice', amountLocal: 50 },
      { userId: 'u2', displayName: 'Bob', amountLocal: 50.01 },
    ],
  });

  assert.deepEqual(valid, { isValid: true });
  assert.equal(invalid.isValid, false);
});

test('native settlement vector reduces circular debt to one payment', () => {
  const transactions = simplifyDebtsNative([
    { userId: 'u1', displayName: 'Alice', netBalance: 60 },
    { userId: 'u2', displayName: 'Bob', netBalance: 0 },
    { userId: 'u3', displayName: 'Charlie', netBalance: -60 },
  ]);

  assert.deepEqual(transactions, [{
    fromUserId: 'u3',
    fromDisplayName: 'Charlie',
    toUserId: 'u1',
    toDisplayName: 'Alice',
    amount: 60,
  }]);
});

test('native settlement cutoff excludes balances at 0.009 and includes values above it', () => {
  assert.deepEqual(simplifyDebtsNative([
    { userId: 'debtor', displayName: 'Debtor', netBalance: -0.009 },
    { userId: 'creditor', displayName: 'Creditor', netBalance: 0.009 },
  ]), []);

  assert.deepEqual(simplifyDebtsNative([
    { userId: 'debtor', displayName: 'Debtor', netBalance: -0.0091 },
    { userId: 'creditor', displayName: 'Creditor', netBalance: 0.0091 },
  ]).map((transaction) => transaction.amount), [0.01]);
});

test('multi-currency base conversions and multi-party debt simplification match @tripsplit/domain', () => {
  const splits = calculateExpenseSplitsMinor({
    amountLocal: 250,
    exchangeRate: 1.5,
    splitMethod: 'percentage',
    payerId: 'u1',
    members: [
      { userId: 'u1', displayName: 'Alice', percentage: 40 },
      { userId: 'u2', displayName: 'Bob', percentage: 40 },
      { userId: 'u3', displayName: 'Charlie', percentage: 20 },
    ],
  });
  assert.deepEqual(splits.map((s) => s.amountLocalMinor), [10000, 10000, 5000]);
  assert.deepEqual(splits.map((s) => s.amountBaseMinor), [15000, 15000, 7500]);

  const multiParty = simplifyDebtsNative([
    { userId: 'u1', displayName: 'Alice', netBalance: -50 },
    { userId: 'u2', displayName: 'Bob', netBalance: -30 },
    { userId: 'u3', displayName: 'Charlie', netBalance: 40 },
    { userId: 'u4', displayName: 'David', netBalance: 40 },
  ]);
  const totalSettled = multiParty.reduce((sum, tx) => sum + tx.amount, 0);
  assert.equal(totalSettled, 80);
  assert.ok(multiParty.length <= 3);
});

test('itemized splits with tax and tip preserve exact minor-unit sum across 3-way splits', () => {
  const itemized = calculateItemizedSplits(
    [{ id: 'item-1', name: 'Shared Platter', amount: 100, assignedUserIds: ['u1', 'u2', 'u3'] }],
    members.map((m) => ({ userId: m.userId, name: m.displayName })),
    18,
    2,
  );
  assert.equal(itemized.length, 3);
  const sum = itemized.reduce((acc, s) => acc + Math.round(s.amount * 100), 0);
  assert.equal(sum, 12000);
});

test('ARCH-03 golden vectors: FX rounding and weighted remainders', () => {
  const members = ['u1', 'u2', 'u3'].map(userId => ({userId, displayName: userId}));
  const fx = calculateExpenseSplitsMinor({amountLocal: 0.03, exchangeRate: 0.5, splitMethod: 'equal', payerId: 'u1', memberIds: members.map(m => m.userId), allTripMembers: members});
  assert.deepEqual(fx.map(s => s.amountLocalMinor), [1, 1, 1]);
  assert.deepEqual(fx.map(s => s.amountBaseMinor), [1, 1, 0]);
  const weighted = calculateExpenseSplitsMinor({amountLocal: 10, exchangeRate: 1, splitMethod: 'percentage', payerId: 'u1', members: members.map((m, i) => ({...m, percentage: [33.33, 33.33, 33.34][i]}))});
  assert.deepEqual(weighted.map(s => s.amountLocalMinor), [333, 333, 334]);
});
