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

test('WAK-11 incomplete or excessive percentages retain entered allocations, not normalized shares', async () => {
  const { isPercentageSplitBalanced } = await import('../../src/components/expenses/expenseFormValidation.ts');
  for (const [a, b] of [[70, 20], [90, 90], [33.33, 66.67]]) {
    const rows = previewExpenseSplits({
      ...draft, splitMethod: 'percentage', parsedAmount:100, currency:'USD', baseCurrency:'USD', exchangeRate:1,
      percentageByMember:{a:String(a), b:String(b)},
    });
    assert.deepEqual(rows.map(row => row.amountLocal), [a,b]);
    assert.equal(isPercentageSplitBalanced(a+b), a+b === 100);
  }
});

test('WAK-11 invalid member percentages cannot offset each other or produce a preview', async () => {
  const { arePercentageInputsValid, parsePercentageInput, buildExpenseSplitPayload, validateExpenseFormState } =
    await import('../../src/components/expenses/expenseFormValidation.ts');
  assert.equal(parsePercentageInput(''),0);
  assert.equal(parsePercentageInput('33.33'),33.33);
  for (const values of [{a:'-10',b:'110'},{a:'70garbage',b:'30'},{a:'Infinity',b:'0'}]) {
    const input = {...draft, splitMethod:'percentage' as const, percentageByMember:values};
    assert.equal(arePercentageInputsValid(draft.activeMembers,values),false);
    assert.deepEqual(previewExpenseSplits(input),[]);
    assert.throws(() => buildExpenseSplitPayload(input),RangeError);
  }
  const blockers = validateExpenseFormState({
    selectedTripId:'trip-a', parsedAmount:100, title:'Meal', stopsCount:0, effectiveStopId:'',
    splitMethod:'percentage', equalMemberIds:[], totalPercent:100, percentageInputsValid:false,
    totalExact:0, totalShares:0,
  });
  assert.ok(blockers.some(blocker => blocker.field === 'split'));
});
