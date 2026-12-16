/** Convert absolute instants to the configured admin timezone rather than browser timezone. */
export function toScheduleLocal(iso: string | null | undefined, timezone: string): string {
  if (!iso || !Number.isFinite(Date.parse(iso))) return '';
  try {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso));
    const get = (type: string) => parts.find(part => part.type === type)?.value;
    return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`;
  } catch { return ''; }
}

/** Reject nonexistent or ambiguous DST wall times instead of silently shifting them. */
export function fromScheduleLocal(value: string, timezone: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const wall = Date.parse(`${value}:00Z`);
  if (!Number.isFinite(wall)) return null;
  const candidates = new Set<number>();
  for (const delta of [-86400000, 0, 86400000]) {
    const sample = wall + delta;
    const formatted = toScheduleLocal(new Date(sample).toISOString(), timezone);
    if (!formatted) return null;
    const offset = Date.parse(`${formatted}:00Z`) - sample;
    const candidate = wall - offset;
    if (toScheduleLocal(new Date(candidate).toISOString(), timezone) === value) candidates.add(candidate);
  }
  return candidates.size === 1 ? new Date([...candidates][0]).toISOString() : null;
}

export function validateScheduleWindow(start: string | null, end: string | null, schedule: boolean, now = Date.now()): string | null {
  if (schedule && (!start || Date.parse(start) <= now)) return 'Choose a future start date and time.';
  if (!end || Date.parse(end) <= now) return 'Choose a future expiry date and time.';
  if (schedule && start && Date.parse(end) <= Date.parse(start)) return 'Expiry must be after the start.';
  return null;
}
