import test from 'node:test';
import assert from 'node:assert/strict';
import {
  allocateMinorUnits,
  calculateExpenseSplitsMinor,
} from '../../src/lib/money.ts';

test('ARCH-03: Web allocateMinorUnits and FX split conversions match backend Decimal vectors', () => {
  assert.deepEqual(allocateMinorUnits(10000, [33.33, 33.33, 33.34]), [3333, 3333, 3334]);
  assert.deepEqual(allocateMinorUnits(5, [1, 1, 1]), [2, 2, 1]);
  assert.deepEqual(allocateMinorUnits(1000, [1, 1, 1]), [334, 333, 333]);

  const members = [
    { userId: 'u1', displayName: 'Alice' },
    { userId: 'u2', displayName: 'Bob' },
    { userId: 'u3', displayName: 'Charlie' },
  ];

  const jpySplits = calculateExpenseSplitsMinor({
    amountLocal: 1000,
    exchangeRate: 1,
    splitMethod: 'equal',
    payerId: 'u1',
    localCurrency: 'JPY',
    baseCurrency: 'INR',
    memberIds: ['u1', 'u2', 'u3'],
    allTripMembers: members,
  });
  assert.deepEqual(jpySplits.map((s) => s.amountLocalMinor), [334, 333, 333]);

  const kwdSplits = calculateExpenseSplitsMinor({
    amountLocal: 10,
    exchangeRate: 1,
    splitMethod: 'equal',
    payerId: 'u1',
    localCurrency: 'KWD',
    baseCurrency: 'KWD',
    memberIds: ['u1', 'u2', 'u3'],
    allTripMembers: members,
  });
  assert.deepEqual(kwdSplits.map((s) => s.amountLocalMinor), [3334, 3333, 3333]);

  const fxSplits = calculateExpenseSplitsMinor({
    amountLocal: 100,
    exchangeRate: 83.575,
    splitMethod: 'percentage',
    payerId: 'u1',
    localCurrency: 'USD',
    baseCurrency: 'INR',
    members: [
      { userId: 'u1', displayName: 'Alice', percentage: 33.33 },
      { userId: 'u2', displayName: 'Bob', percentage: 33.33 },
      { userId: 'u3', displayName: 'Charlie', percentage: 33.34 },
    ],
  });
  assert.deepEqual(fxSplits.map((s) => s.amountLocalMinor), [3333, 3333, 3334]);
  const totalBaseMinor = fxSplits.reduce((sum, s) => sum + s.amountBaseMinor, 0);
  assert.equal(totalBaseMinor, 835750);
});
