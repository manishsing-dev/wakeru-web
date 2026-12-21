export function formatTemplateCount(count: number, locale?: string): string {
  return `${new Intl.NumberFormat(locale).format(count)} ${count === 1 ? 'template' : 'templates'}`;
}

export function formatItineraryDay(dayNumber: number, title?: string | null): string {
  const label = `Day ${dayNumber}`;
  const prefix = new RegExp(`^(?:Day\\s+${dayNumber}\\s*[:–-]\\s*)+`, 'i');
  const cleanTitle = title?.trim().replace(prefix, '');
  if (!cleanTitle || cleanTitle.toLowerCase() === label.toLowerCase()) return label;
  return `${label}: ${cleanTitle}`;
}
