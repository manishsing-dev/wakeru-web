import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { splitEqual, getCurrencyConfig, toMinorUnits } from '../../src/lib/money.ts';
import { exactExpenseV1 } from '../../src/lib/exactExpenseV1.ts';

const vectors = JSON.parse(readFileSync(new URL('./expense-v1.json', import.meta.url), 'utf8'));
const members = ['a', 'b', 'c'].map(userId => ({ userId, displayName: userId }));
test('v1 equal and exact expense vectors', () => {
  assert.equal(vectors.version, 1);
  for (const [currency, amount, expected] of vectors.equal) {
    assert.deepEqual(splitEqual(toMinorUnits(amount, currency), members).map(m => m.amountMinor), expected);
  }
  for (const [currency, amountLocal, parts, expected, ids] of vectors.exact) {
    const shares = parts.map((value: number, i: number) => ({ userId: ids?.[i] ?? members[i].userId, amountLocal: value }));
    assert.deepEqual(exactExpenseV1({ currency, amountLocal, members: shares }, getCurrencyConfig(currency).decimals), expected);
  }
});
