import { formatBookingQuote } from './bookingCheckoutReview.ts';

/** Display only: preserve the recorded cancellation/history reason without
 * exposing the known internal cleanup marker. Never use for status or eligibility. */
export function formatBookingReason(value?: string | null): string | undefined {
  if (!value) return undefined;
  if (!/^\[AUDIT_CLEANUP\](?:\s|$)/i.test(value)) return value;
  const reason = value.replace(/^\[AUDIT_CLEANUP\]\s*/i, '').trim();
  if (/^Conflicting owner self-booking automatically cancell?ed\.?$/i.test(reason)) {
    return 'A conflicting booking by the venue owner was automatically cancelled.';
  }
  return reason || undefined;
}

/** Use the existing checkout currency whitelist/exponent. Signed rows are only
 * presentation (discounts); booking/checkout validation remains unchanged. */
export function formatBookingDisplayAmount(amountMinor: unknown, currency: unknown, allowDiscount = false): string {
  if (typeof amountMinor !== 'number' || !Number.isSafeInteger(amountMinor) || (!allowDiscount && amountMinor < 0)) return 'Unavailable';
  const amount = formatBookingQuote({ priceSnapshotMinor: Math.abs(amountMinor), currency });
  return amount ? (amountMinor < 0 ? '−' + amount : amount) : 'Unavailable';
}

type DisplayBooking = { currency?: unknown; priceSnapshotMinor?: unknown; priceBreakdown?: {
  currency?: unknown; travelerPaysMinor?: unknown; totalMinor?: unknown;
} | null };

/** Do not attach one currency's amount to a different currency, even on
 * legacy rows. Prefer the itemized traveler total only when provided. */
export function bookingDisplayBreakdownCurrency(booking: DisplayBooking): unknown {
  const currency = booking.priceBreakdown?.currency;
  return booking.currency != null && booking.currency !== currency ? undefined : currency;
}

export function formatBookingDisplayTotal(booking: DisplayBooking): string {
  const breakdown = booking.priceBreakdown;
  const total = breakdown?.travelerPaysMinor ?? breakdown?.totalMinor;
  return total != null
    ? formatBookingDisplayAmount(total, bookingDisplayBreakdownCurrency(booking))
    : formatBookingDisplayAmount(booking.priceSnapshotMinor, booking.currency);
}
