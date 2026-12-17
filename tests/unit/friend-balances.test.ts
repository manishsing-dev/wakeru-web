import test from 'node:test';
import assert from 'node:assert/strict';
import { friendBalances, friendNet } from '../../src/lib/friendBalances.ts';

test('friend balances never cancel across currencies', () => {
  const mixed = { settlementBalance: null, byCurrency: [
    { baseCurrency: 'INR', settlementBalance: 20 },
    { baseCurrency: 'USD', settlementBalance: -20 },
  ] };
  assert.deepEqual(friendBalances(mixed, 'JPY'), mixed.byCurrency);
  assert.deepEqual(friendNet([mixed, { baseCurrency: 'INR', settlementBalance: 2 }], 'JPY'),
    new Map([['INR', 22], ['USD', -20]]));
});

test('absent balance is unavailable and a legacy zero is settled', () => {
  assert.equal(friendNet([{ settlementBalance: null }], 'INR'), null);
  assert.equal(friendNet([{ settlementBalance: 0 }], 'INR')?.size, 0);
});
