export interface BudgetCategoryActivity {
  currency: string;
  count: number;
  spent: number;
}

/** /finance/budget/categories reports only the current UTC month, not lifetime
 * spend and not the month's budget currency if the returned row differs. */
export function getBudgetCategoryActivity(
  row: {currency?: unknown; count?: unknown; totalSpent?: unknown} | undefined,
  selectedMonth: string,
  currentUtcMonth: string,
): BudgetCategoryActivity | null {
  if (selectedMonth !== currentUtcMonth || !/^\d{4}-(0[1-9]|1[0-2])$/.test(selectedMonth) || !row) return null;
  const {currency,count,totalSpent} = row;
  if (typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency) ||
      typeof count !== 'number' || !Number.isSafeInteger(count) || count <= 0 ||
      typeof totalSpent !== 'number' || !Number.isFinite(totalSpent)) return null;
  return {currency,count,spent:totalSpent};
}
