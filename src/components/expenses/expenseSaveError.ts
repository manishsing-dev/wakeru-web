/** Match only the explicit server conflict; other errors remain unconfirmed. */
export function isPaymentClaimConflict(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { status?: unknown; code?: unknown };
  return candidate.status === 409 && candidate.code === 'PAYMENT_CLAIM_EXISTS';
}
