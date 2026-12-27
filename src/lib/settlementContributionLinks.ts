function exactId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.trim() === value;
}
function participantIds(value: unknown): string[] {
  if (exactId(value)) return [value];
  if (!value || typeof value !== 'object' || Array.isArray(value)) return [];
  const row = value as Record<string, unknown>;
  return [row.userId, row.firebaseUid, row._id, row.id].filter(exactId);
}
/** Never assign a user's debt or receipt by matching display names. */
export function settlementParticipantRole(
  row: { from: unknown; to: unknown },
  userIds: ReadonlySet<string>,
): 'payer' | 'receiver' | 'observer' {
  const from = participantIds(row.from).some(id => userIds.has(id));
  const to = participantIds(row.to).some(id => userIds.has(id));
  if (from === to) return 'observer';
  return from ? 'payer' : 'receiver';
}
const expenseId = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
export const exactSettlementHistoryAmount = (value: unknown): number | null => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
export function verifiedContributionIds(value: unknown): string[] | null {
  if (!Array.isArray(value) || !Array.from(value).every(expenseId) || new Set(value).size !== value.length) return null;
  return value;
}
/** The server's explicit contribution IDs are authoritative, not name matches
 * or estimates from the debtor's other transactions. Missing pages remain missing. */
export function verifiedContributionRows<T extends { _id?: unknown; id?: unknown }>(
  links: unknown,
  expenses: readonly T[],
): { total: number | null; rows: T[] } {
  const ids = verifiedContributionIds(links);
  if (!ids) return { total: null, rows: [] };
  const exact = new Map<string, T>();
  const ambiguous = new Set<string>();
  for (const expense of expenses) {
    if (!expense || typeof expense !== 'object') continue;
    const id = expense._id ?? expense.id;
    if (!expenseId(id) || (expense._id !== undefined && expense.id !== undefined && expense._id !== expense.id)) continue;
    if (exact.has(id)) ambiguous.add(id);
    else exact.set(id, expense);
  }
  return { total: ids.length, rows: ids.flatMap(id => !ambiguous.has(id) && exact.has(id) ? [exact.get(id)!] : []) };
}
export function contributionLabel(total: number | null): string {
  return total === null ? 'Expense links unavailable' : `${total} linked ${total === 1 ? 'expense' : 'expenses'}`;
}
