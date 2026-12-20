// Expense DTO v1. Generated client copies originate in wakeru/contracts/expense-v1.
// Validation applies to submitted expenses. Signed ledger deltas use a separate contract.
export interface ExactExpenseV1 {
  currency: string;
  amountLocal: number;
  members: ReadonlyArray<{ userId: string; amountLocal: number }>;
}

export function exactMinorV1(amount: number, decimals: number): number | null {
  if (
    !Number.isFinite(amount) ||
    amount < 0 ||
    amount > 1e12 ||
    ![0, 2, 3].includes(decimals)
  )
    return null;
  const scale = 10 ** decimals;
  const minor = Math.round(amount * scale);
  return Number.isSafeInteger(minor) && minor / scale === amount ? minor : null;
}

export function exactExpenseV1(
  input: ExactExpenseV1,
  decimals: number,
): number[] | null {
  const total = exactMinorV1(input.amountLocal, decimals);
  if (
    !/^[a-z]{3}$/i.test(input.currency) ||
    !total ||
    !input.members.length ||
    input.members.length > 100
  )
    return null;
  const ids = new Set<string>();
  const shares: number[] = [];
  let remaining = total;
  for (const { userId, amountLocal } of input.members) {
    const minor = exactMinorV1(amountLocal, decimals);
    if (!userId || ids.has(userId) || minor === null || minor > remaining)
      return null;
    ids.add(userId);
    shares.push(minor);
    remaining -= minor;
  }
  return remaining === 0 ? shares : null;
}
