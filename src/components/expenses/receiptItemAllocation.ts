import { exactMinorV1 } from '../../lib/exactExpenseV1.ts';

export type ReceiptItemAllocation =
  | {
      ok: true;
      shares: { userId: string; amountMinor: number; amountLocal: number }[];
    }
  | { ok: false; reason: string };

type Item = {
  id: string;
  price: number;
  assignedMemberIds: readonly string[];
};

/** A reviewed price is the whole line total, not the unit price. No unreviewed residual is allocated. */
export function allocateReceiptItems(
  items: readonly Item[],
  memberIds: readonly string[],
  total: number,
  tax: number,
  decimals: number,
  tip = 0,
): ReceiptItemAllocation {
  const fail = (reason: string): ReceiptItemAllocation => ({
    ok: false,
    reason,
  });
  if (
    !items.length ||
    items.length > 100 ||
    !memberIds.length ||
    memberIds.length > 100
  )
    return fail('Add receipt items and confirm the trip members.');
  const members = new Set(memberIds);
  if (members.size !== memberIds.length || memberIds.some(id => !id))
    return fail('Trip members are unavailable. Reload the trip.');
  const totalMinor = exactMinorV1(total, decimals);
  const taxMinor = exactMinorV1(tax, decimals);
  const tipMinor = exactMinorV1(tip, decimals);
  if (!totalMinor || taxMinor === null || tipMinor === null ||
      taxMinor > totalMinor || tipMinor > totalMinor - taxMinor)
    return fail(
      'Enter a valid receipt total, tax and tip in the selected currency.',
    );
  const subtotal = totalMinor - taxMinor - tipMinor;
  if (subtotal <= 0) return fail('Receipt subtotal must be greater than zero.');

  const shares = new Map(memberIds.map(id => [id, 0]));
  const seen = new Set<string>();
  let remaining = subtotal;
  for (const item of items) {
    const amount = exactMinorV1(item.price, decimals);
    const assigned = [...new Set(item.assignedMemberIds)].sort();
    if (!item.id || seen.has(item.id) || amount === null || amount > remaining)
      return fail(
        'Review the line items: their totals must match the receipt before tax and tip.',
      );
    if (
      !assigned.length ||
      assigned.length !== item.assignedMemberIds.length ||
      assigned.some(id => !members.has(id))
    )
      return fail('Assign every item to current trip members exactly once.');
    seen.add(item.id);
    remaining -= amount;
    const base = Math.floor(amount / assigned.length);
    const extra = amount % assigned.length;
    assigned.forEach((id, i) =>
      shares.set(id, shares.get(id)! + base + (i < extra ? 1 : 0)),
    );
  }
  if (remaining !== 0)
    return fail(
      'Line item totals plus tax and tip must equal the receipt total exactly.',
    );

  // Allocate tax and explicitly entered tip independently against reviewed
  // line subtotals, conserving each charge and breaking ties by member ID.
  const distribute = (chargeMinor: number) => {
    const ranked = [...shares.entries()].map(([userId, amountMinor]) => {
      const weighted = BigInt(chargeMinor) * BigInt(amountMinor);
      return { userId, part: Number(weighted / BigInt(subtotal)),
        remainder: weighted % BigInt(subtotal) };
    });
    let residual = chargeMinor - ranked.reduce((sum, row) => sum + row.part, 0);
    ranked.sort((a,b) => a.remainder === b.remainder
      ? a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0
      : a.remainder > b.remainder ? -1 : 1);
    for (const row of ranked) {
      if (residual <= 0) break;
      row.part += 1;
      residual -= 1;
    }
    return new Map(ranked.map(row => [row.userId,row.part]));
  };
  const taxes = distribute(taxMinor), tips = distribute(tipMinor);
  const amounts = [...taxes.keys()]
    .map(userId => {
      const amountMinor = shares.get(userId)! + taxes.get(userId)! + tips.get(userId)!;
      return {userId, amountMinor, amountLocal: amountMinor / 10 ** decimals};
    });
  return { ok: true, shares: amounts };
}
