import assert from 'node:assert/strict';
import test from 'node:test';
import { previewExpenseSplits } from '../../src/components/expenses/previewExpenseSplits.ts';

const draft = {
  activeMembers: [{userId:'a', displayName:'A'}, {userId:'b', displayName:'B'}],
  effectivePaidBy: 'a',
  parsedAmount: 101, currency: 'JPY', baseCurrency: 'USD', exchangeRate: 0.01,
  equalMemberIds: ['a','b'],
  exactByMember: {a:'51', b:'50'},
  sharesByMember: {a:'1', b:'1'},
  percentageByMember: {a:'50', b:'50'},
};
for (const splitMethod of ['equal','percentage','exact','shares','personal'] as const) {
  test('IMP-01 ' + splitMethod + ' preview reconciles JPY and USD minor units', () => {
    const rows = previewExpenseSplits({...draft, splitMethod});
    assert.deepEqual(rows.map(r => r.amountLocal), splitMethod === 'personal' ? [101] : [51,50]);
    assert.deepEqual(rows.map(r => r.amountBase), splitMethod === 'personal' ? [1.01] : [0.51,0.5]);
  });
}
test('IMP-01 base rounding is allocated once and zero-share members stay excluded', () => {
  const input = {...draft, parsedAmount:1.005, currency:'KWD', exchangeRate:1};
  const rows = previewExpenseSplits({...input, splitMethod:'equal'});
  assert.equal(rows.reduce((total,row) => total + Math.round(row.amountBase * 100),0), 101);
  const selected = previewExpenseSplits({...input, splitMethod:'shares', sharesByMember:{a:'0', b:'2'}});
  assert.deepEqual(selected.map(r => r.userId), ['b']);
});
