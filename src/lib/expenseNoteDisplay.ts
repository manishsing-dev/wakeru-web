/** Presentation only: the API decides whether the viewer may receive plaintext.
 * Do not attempt to recover a protected note or treat a sentinel as note text.
 */
export function getExpenseNoteDisplay(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  if (/^\[(?:ENCRYPTED_PII|REDACTED)\]$/i.test(value.trim())) {
    return 'This note is protected and is not available to view.';
  }
  return value;
}
