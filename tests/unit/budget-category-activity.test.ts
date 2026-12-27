import test from 'node:test';
import assert from 'node:assert/strict';
import { getBudgetCategoryActivity } from '../../src/lib/budgetCategoryActivity.ts';

test('current UTC category activity keeps the returned denomination and known zero',()=>{
  const row={currency:'USD',count:2,totalSpent:45.67};
  assert.deepEqual(getBudgetCategoryActivity(row,'2026-12','2026-12'),{currency:'USD',count:2,spent:45.67});
  assert.deepEqual(getBudgetCategoryActivity({...row,totalSpent:0},'2026-12','2026-12'),{currency:'USD',count:2,spent:0});
});
test('current-month-only endpoint cannot provide historical or future month activity',()=>{
  const row={currency:'USD',count:2,totalSpent:45.67};
  assert.equal(getBudgetCategoryActivity(row,'2026-11','2026-12'),null);
  assert.equal(getBudgetCategoryActivity(row,'2027-01','2026-12'),null);
  assert.equal(getBudgetCategoryActivity(row,'2026-13','2026-13'),null);
});
test('unavailable or malformed category activity never becomes zero/INR',()=>{
  for(const row of [
    undefined,{currency:'USD',count:0,totalSpent:0},{count:2,totalSpent:12},
    {currency:'USD',count:2,totalSpent:null},{currency:'USD',count:2,totalSpent:Infinity},
    {currency:'USD',count:-1,totalSpent:30},{currency:'USD',count:1.5,totalSpent:30},
  ])assert.equal(getBudgetCategoryActivity(row,'2026-12','2026-12'),null);
});
