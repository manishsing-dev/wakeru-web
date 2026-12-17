export interface FriendBalance {
  baseCurrency?: string | null;
  settlementBalance?: number | null;
  byCurrency?: { baseCurrency: string; settlementBalance: number }[];
}

export function friendBalances(friend: FriendBalance, fallback: string) {
  if (friend.byCurrency?.length) return friend.byCurrency;
  return typeof friend.settlementBalance === 'number'
    ? [{ baseCurrency: friend.baseCurrency || fallback, settlementBalance: friend.settlementBalance }]
    : [];
}

export function friendNet(friends: FriendBalance[], fallback: string) {
  const totals = new Map<string, number>();
  for (const friend of friends) {
    const rows = friendBalances(friend, fallback);
    if (!rows.length) return null;
    for (const { baseCurrency, settlementBalance } of rows) {
      if (settlementBalance === 0) continue;
      totals.set(baseCurrency, (totals.get(baseCurrency) ?? 0) + settlementBalance);
    }
  }
  return totals;
}
