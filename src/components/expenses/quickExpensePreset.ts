/** Local draft shortcuts; intentionally contain no amount, split, payer, or receipt data. */
export const QUICK_EXPENSE_PRESETS = [
  { id: 'breakfast', title: 'Breakfast', category: 'food' },
  { id: 'lunch', title: 'Lunch', category: 'food' },
  { id: 'dinner', title: 'Dinner', category: 'food' },
  { id: 'taxi', title: 'Taxi', category: 'transport' },
  { id: 'fuel', title: 'Fuel', category: 'transport' },
  { id: 'stay', title: 'Accommodation', category: 'stay' },
  { id: 'tickets', title: 'Activity tickets', category: 'activity' },
] as const;

export function quickExpensePreset(
  id: string,
  currentTitle: string,
  existingPrefill: boolean,
): { title: string; category: (typeof QUICK_EXPENSE_PRESETS)[number]['category'] } | null {
  if (existingPrefill || currentTitle.trim()) return null;
  const preset = QUICK_EXPENSE_PRESETS.find((item) => item.id === id);
  return preset ? { title: preset.title, category: preset.category } : null;
}
