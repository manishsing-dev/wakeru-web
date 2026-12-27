/**
 * Treat the vendor-controlled listing name as literal spreadsheet text.
 * Do this before CSV quoting; quotes alone do not prevent formula evaluation.
 * Leave metric cells untouched, including legitimately negative numeric values.
 */
export function spreadsheetSafeListingName(value: string): string {
  return /^\s*[=+\-@＝＋－＠\t\r\n]/u.test(value) ? `'${value}` : value;
}

/** Quote every text or metric cell; literal-text guarding is applied only to listing names. */
export function serializeVendorAnalyticsCsv(rows: readonly (readonly string[])[]): string {
  return rows.map(row => row.map(value => `"${value.replace(/"/g, '""')}"`).join(',')).join('\r\n');
}
