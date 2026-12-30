import { WORLD_COUNTRIES, SUPPORTED_CURRENCIES } from '../constants/countries.ts';

export const PLANNER_CURRENCIES = [...new Set([
  ...SUPPORTED_CURRENCIES.map(c => c.code), ...WORLD_COUNTRIES.map(c => c.currency), 'CLF', 'UYW',
  // Include real ISO currencies beyond Wakeru's popular currency menu.
  ...(typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('currency') : []),
])].filter(code => /^[A-Z]{3}$/.test(code)).sort();

// Explicit transaction minor-unit exceptions. ICU's cash-display defaults can
// round IDR/HUF/COP to zero, unlike their ISO denomination.
const ZERO_MINOR = new Set('BIF CLP DJF GNF ISK JPY KMF KRW PYG RWF UGX VND VUV XAF XOF XPF'.split(' '));
const THREE_MINOR = new Set('BHD IQD JOD KWD LYD OMR TND'.split(' '));
const FOUR_MINOR = new Set(['CLF','UYW']);
export function plannerCurrencyDecimals(currency: string): number {
  return ZERO_MINOR.has(currency) ? 0 : THREE_MINOR.has(currency) ? 3 : FOUR_MINOR.has(currency) ? 4 : 2;
}

export function validPlannerCurrency(raw: unknown): string | null {
  const code = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  return PLANNER_CURRENCIES.includes(code) ? code : null;
}

export function validPlannerDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const date = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0,10) === value;
}

export function validPlannerTime(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function validPlannerDuration(value: string): boolean {
  const raw = value.trim().toLowerCase();
  if (/^\d{1,3}:[0-5]\d$/.test(raw)) {
    const [h,m] = raw.split(':').map(Number);
    return h * 60 + m > 0 && h * 60 + m <= 30 * 1440;
  }
  const match = /^(?:(\d{1,2})\s*d(?:ays?)?\s*)?(?:(\d{1,3})\s*h(?:rs?|ours?)?\s*)?(?:(\d{1,4})\s*m(?:in(?:ute)?s?)?)?$/.exec(raw);
  if (!match || !match.slice(1).some(Boolean)) return false;
  const [, days, hours, minutes] = match;
  if (days && Number(hours) >= 24 || (days || hours) && Number(minutes) >= 60) return false;
  const total = Number(days || 0)*1440 + Number(hours || 0)*60 + Number(minutes || 0);
  return total > 0 && total <= 30*1440;
}

export function validPlannerFlightNumber(value: string): boolean {
  // IATA (two alphanumerics incl. a letter) or ICAO (three letters), then
  // 1–4 digits and optional operational suffix. No airport lookup is implied.
  return /^(?:[A-Z][A-Z0-9]|[0-9][A-Z]|[A-Z]{3})\s?\d{1,4}[A-Z]?$/i.test(value.trim());
}

const plain = (value: string, max: number) => value.trim().length <= max && !/[\u0000-\u001f\u007f]/.test(value);
export function validPlannerName(value: string, max = 150, allowSingle = false): boolean {
  return plain(value,max) && (allowSingle || Array.from(value.trim()).length >= 2) && /\p{L}/u.test(value);
}
export function validPlannerTask(value: string): boolean {
  // Do not attempt semantic/gibberish detection or reject non-English tasks.
  return validPlannerName(value, 160);
}
export type PlannerKind = 'flight' | 'stay' | 'transport';
export type PlannerFieldErrors = Record<string, string>;

export function validatePlannerBooking(kind: PlannerKind, draft: Record<string,string>): { errors: PlannerFieldErrors; cost: number; currency: string | null } {
  const errors: PlannerFieldErrors = {};
  const val = (key: string) => (draft[key] ?? '').trim();
  const name = (key: string, message: string, required = false) => {
    if ((required || val(key)) && !validPlannerName(val(key), 150, key === 'from' || key === 'to' || key === 'hotelName')) errors[key] = message;
  };
  const field = (key: string, max: number) => {
    if (!plain(draft[key] ?? '',max)) errors[key] = `Enter at most ${max} characters without control characters.`;
  };
  const date = (key: string) => { if (val(key) && !validPlannerDate(val(key))) errors[key] = 'Enter a valid calendar date.'; };
  if (kind === 'stay') {
    name('hotelName','Enter a property name containing letters.',true);
    date('checkIn'); date('checkOut');
    if (val('checkIn') && val('checkOut') && val('checkOut') < val('checkIn')) errors.checkOut = 'Check-out cannot be earlier than check-in.';
    if (val('status') && !['confirmed','pending','cancelled'].includes(val('status'))) errors.status = 'Select a valid status.';
    field('address', 250); field('confirmationNo', 100); field('contact', 200); field('notes', 500);
  } else {
    name('from','Enter a named origin or airport/station code, not only numbers.',true);
    name('to','Enter a named destination or airport/station code, not only numbers.',true);
    if (kind === 'flight') {
      name('airline','Enter a valid airline name or carrier code.');
      if (val('flightNo') && !validPlannerFlightNumber(val('flightNo'))) errors.flightNo = 'Use a carrier code and 1–4 digits (e.g. AI 203, SQ923).';
      if (!['departure','return','connecting'].includes(val('type'))) errors.type = 'Select a valid flight leg.';
      if (!['confirmed','pending','cancelled'].includes(val('status'))) errors.status = 'Select a valid status.';
      field('terminal', 40); field('gate', 40);
    } else {
      name('operator','Enter an operator name or code.');
      if (val('status') && !['confirmed','pending','cancelled'].includes(val('status'))) errors.status = 'Select a valid status.';
      if (!['train','bus','taxi','ferry','cab','car rental','other','car-rental','flight'].includes(val('type'))) errors.type = 'Select a valid transport mode.';
      field('pnr', 100); field('notes', 500);
    }
    field('bookingRef', 100);
    date('date');
    if (val('time') && !validPlannerTime(val('time'))) errors.time = 'Use 24-hour time (HH:MM).';
    if (val('duration') && !validPlannerDuration(val('duration'))) errors.duration = 'Enter a duration such as 3h 25m, 45m, or 03:25.';
  }
  const currency = validPlannerCurrency(val('currency'));
  const raw = val('cost');
  const cost = raw ? Number(raw) : 0;
  if ((val('currency') || cost > 0) && !currency) errors.currency = 'Select a supported currency.';
  const decimals = currency ? plannerCurrencyDecimals(currency) : 2;
  const digits = decimals ? new RegExp(`^\\d+(?:\\.\\d{1,${decimals}})?$`) : /^\d+$/;
  const exactDigits = (value: string) => {
    const [whole, fractional = ''] = value.split('.');
    return Number(whole + fractional.padEnd(decimals,'0'));
  };
  if (raw && (!digits.test(raw) || !Number.isFinite(cost) || cost < 0 || cost > 1e12 ||
    !Number.isSafeInteger(exactDigits(raw)) || exactDigits(cost.toFixed(decimals)) !== exactDigits(raw))) {
    errors.cost = `Enter a non-negative amount in plain decimal notation (${decimals} decimal places maximum).`;
  }
  return { errors, cost, currency };
}
