type ClaimTransaction = { status?: unknown; settledExpenseIds?: unknown };

/** A reviewed expense allocation is not proof that an awaiting payment claim changed. */
export function expenseClaimNotice(
  transactions: unknown,
  expenseId: string | undefined,
): 'linked' | 'trip' | null {
  if (!expenseId || !Array.isArray(transactions)) return null;
  const awaiting = transactions.filter((value): value is ClaimTransaction =>
    Boolean(value && typeof value === 'object' &&
      String((value as ClaimTransaction).status ?? '').toLowerCase() === 'initiated'));
  if (!awaiting.length) return null;
  const linked = awaiting.some(tx =>
    Array.isArray(tx.settledExpenseIds) && tx.settledExpenseIds.some(id => id === expenseId));
  return linked ? 'linked' : 'trip';
}
