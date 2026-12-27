/** Presentation only: the API decides whether the viewer may receive plaintext.
 * Do not attempt to recover a protected note or treat a sentinel as note text.
 */
export function isProtectedExpenseNote(value: unknown): boolean {
  return typeof value === 'string' && /^\[(?:ENCRYPTED_PII|REDACTED)\]$/i.test(value.trim());
}

export function getExpenseNoteDisplay(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  if (isProtectedExpenseNote(value)) {
    return 'This note is protected and is not available to view.';
  }
  return value;
}

/** Protected placeholders are not editable content and must not be resubmitted. */
export function editableExpenseNote(value: unknown): string {
  return typeof value === 'string' && !isProtectedExpenseNote(value) ? value : '';
}

/** The API accepts an explicit empty string to clear a readable note. Omit
 * unchanged values and entirely omit a protected original, never overwrite it. */
export function expenseNotePayload(text: string, editing: boolean, original: unknown, touched = true): { notes?: string } {
  if (editing && (!touched || isProtectedExpenseNote(original))) return {};
  const value = text.trim();
  if (!editing) return value ? { notes: value } : {};
  const previous = editableExpenseNote(original).trim();
  return value === previous ? {} : { notes: value };
}
