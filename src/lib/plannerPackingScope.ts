import type { IPackingCategory, IPackingItem, ITravelPlan } from '../types/travelPlan.types';

type Row = Record<string, unknown>;
const record = (value: unknown): value is Row => Boolean(value && typeof value === 'object' && !Array.isArray(value));

export function visiblePackingItem(item: unknown, owners: ReadonlySet<string>, scope?: 'personal' | 'shared'): item is IPackingItem {
  if (!owners.size || !record(item) || typeof item.name !== 'string' || !item.name.trim()) return false;
  if (item.isPrivate !== undefined && typeof item.isPrivate !== 'boolean') return false;
  if (item.scope === 'shared') return item.isPrivate !== true && scope !== 'personal';
  if (scope === 'shared' || (item.scope !== undefined && item.scope !== 'personal')) return false;
  const owner = item.ownerUserId;
  return typeof owner === 'string' && owner.length > 0 && owner.trim() === owner && owners.has(owner);
}

export function visiblePackingCategories(list: unknown, owners: ReadonlySet<string>, scope?: 'personal' | 'shared'): IPackingCategory[] {
  if (!Array.isArray(list)) return [];
  const categories: IPackingCategory[] = [];
  const legacy: IPackingItem[] = [];
  for (const row of list) {
    if (!record(row)) continue;
    if ('items' in row) {
      if (!Array.isArray(row.items) || typeof row.category !== 'string') continue;
      const items = row.items.filter(item => visiblePackingItem(item, owners, scope)).map(item => ({ ...item, checked: item.checked === true }));
      if (items.length) categories.push({ ...row, category: row.category, items });
    } else if (visiblePackingItem(row, owners, scope)) legacy.push({ ...row, checked: row.checked === true });
  }
  if (legacy.length) categories.push({ category: 'Other packing items', items: legacy });
  return categories;
}

export function packingCounts(categories: readonly IPackingCategory[]) {
  const items = categories.flatMap(category => category.items);
  const done = items.filter(item => item.checked === true).length;
  const total = items.length;
  const essentialRemaining = items.filter(item => item.priority === 'essential' && item.checked !== true).length;
  return { done, total, essentialRemaining, percent: total ? Math.round(done / total * 100) : 0 };
}

export function packingRowId(row: { _id?: string; id?: string }) {
  const id = row._id ?? row.id;
  return typeof id === 'string' && id.length > 0 && id.trim() === id &&
    (row._id === undefined || row.id === undefined || row._id === row.id) ? id : '';
}

export function filterPackingPlan(plan: ITravelPlan, owners: ReadonlySet<string>): ITravelPlan {
  if (!Array.isArray(plan.packingList)) return plan;
  const packingList = visiblePackingCategories(plan.packingList, owners);
  const packing = packingCounts(packingList).percent;
  const p = plan.planningProgress;
  const percent = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 0;
  return {
    ...plan, packingList,
    ...(p ? { planningProgress: { ...p, packing, overall: Math.round((packing + percent(p.checklist) + percent(p.documents) + percent(p.bookings)) / 4) } } : {}),
  };
}

/** Older API snapshots can contain all travelers' private packing aggregates. */
export function verifiedPackingReadiness(plan: ITravelPlan | null | undefined): number | undefined {
  const progress = plan?.planningProgress?.overall;
  return plan?.packingScopeVersion === 1 && typeof progress === 'number' && Number.isFinite(progress) && progress >= 0 && progress <= 100
    ? progress : undefined;
}

/** API replies may use either the status or success envelope. Contradictory proof is invalid. */
export function successfulPackingResponse(raw: unknown): boolean {
  return record(raw) && (raw.status === 'success' || raw.success === true) &&
    (raw.status == null || raw.status === 'success') && (raw.success == null || raw.success === true);
}

export function packingMutationReceipt(raw: unknown, tripId: string): ITravelPlan | undefined {
  if (!record(raw) || !successfulPackingResponse(raw) || !record(raw.data)) return undefined;
  const plan = record(raw.data.plan) ? raw.data.plan : record(raw.data.data) ? raw.data.data : raw.data;
  return plan.tripId === tripId ? plan as unknown as ITravelPlan : undefined;
}

export function confirmsPackingAssignment(raw: unknown, tripId: string, categoryId: string, itemId: string, assignee: string | null): boolean {
  const plan = packingMutationReceipt(raw, tripId);
  if (!plan || plan.packingScopeVersion !== 1 || !Array.isArray(plan.packingList)) return false;
  const categories = plan.packingList.filter((row): row is IPackingCategory => record(row) && Array.isArray(row.items) && packingRowId(row) === categoryId);
  if (categories.length !== 1) return false;
  const items = categories[0].items.filter(row => packingRowId(row) === itemId);
  return items.length === 1 && items[0].scope === 'shared' && (items[0].assignedTo ?? null) === assignee;
}

/** Keep only scoped packing acknowledgement in mutation state, never the API's full plan payload. */
export function scopedPackingMutationReceipt(raw: unknown, tripId: string, owners: ReadonlySet<string>) {
  const plan = packingMutationReceipt(raw, tripId);
  if (!owners.size || !plan || !Array.isArray(plan.packingList)) return undefined;
  return {
    status: 'success' as const,
    data: {
      tripId,
      ...(plan.packingScopeVersion === 1 ? { packingScopeVersion: 1 as const } : {}),
      packingList: visiblePackingCategories(plan.packingList, owners),
    },
  };
}
