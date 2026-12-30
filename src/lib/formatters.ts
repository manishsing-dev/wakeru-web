import { ExpenseCategory } from '../types/expense.types';
import { getCurrencyConfig, minorUnitsToMajor } from './money';
import { useRegionStore } from '@/stores/region.store';

export interface FormatDateOptions {
  locale?: string;
  timezone?: string;
}

function resolveCurrencyLocale(currency: string, localeOverride?: string): string {
  if (localeOverride) return localeOverride;
  const upper = currency.toUpperCase();
  if (upper === 'INR') return 'en-IN';
  const stateLocale = useRegionStore.getState().locale;
  if (stateLocale) return stateLocale;
  if (upper === 'GBP') return 'en-GB';
  if (upper === 'EUR') return 'en-IE';
  if (upper === 'SGD') return 'en-SG';
  return 'en-US';
}

function resolveDateLocaleAndZone(opts?: FormatDateOptions): {
  locale: string;
  timeZone?: string;
} {
  const state = useRegionStore.getState();
  return {
    locale: opts?.locale || state.locale || 'en-IN',
    timeZone: opts?.timezone || state.timezone || undefined,
  };
}

export function formatCurrency(
  amount: number,
  currency?: string,
  localeOverride?: string,
  precisionOverride?: number,
): string {
  const resolvedCurrency = (
    currency ||
    useRegionStore.getState().currency ||
    'INR'
  ).toUpperCase();
  const cfg = getCurrencyConfig(resolvedCurrency);
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const decimals = precisionOverride ?? cfg.decimals;

  try {
    return new Intl.NumberFormat(resolveCurrencyLocale(resolvedCurrency, localeOverride), {
      style: 'currency',
      currency: resolvedCurrency,
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(safeAmount);
  } catch {
    return `${cfg.symbol} ${safeAmount.toFixed(decimals)}`;
  }
}

export function minorToMajor(
  minorAmount?: string | number | bigint | null,
  currency?: string,
): number {
  const resolvedCurrency = (
    currency ||
    useRegionStore.getState().currency ||
    'INR'
  ).toUpperCase();
  return minorUnitsToMajor(minorAmount, resolvedCurrency);
}

export function formatMinorCurrency(
  minorAmount?: string | number | bigint | null,
  currency?: string,
  localeOverride?: string,
): string {
  const resolvedCurrency = (
    currency ||
    useRegionStore.getState().currency ||
    'INR'
  ).toUpperCase();
  const cfg = getCurrencyConfig(resolvedCurrency);
  const major = minorToMajor(minorAmount, resolvedCurrency);
  return formatCurrency(major, cfg.code, localeOverride);
}

export function formatCompactCurrency(
  amount: number,
  currency?: string,
): string {
  const resolvedCurrency = (
    currency ||
    useRegionStore.getState().currency ||
    'INR'
  ).toUpperCase();
  const cfg = getCurrencyConfig(resolvedCurrency);
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';

  if (resolvedCurrency === 'INR') {
    if (abs >= 10_000_000) return `${sign}${cfg.symbol}${(abs / 10_000_000).toFixed(2)}Cr`;
    if (abs >= 100_000) return `${sign}${cfg.symbol}${(abs / 100_000).toFixed(2)}L`;
    if (abs >= 1_000) return `${sign}${cfg.symbol}${(abs / 1_000).toFixed(1)}K`;
    return formatCurrency(amount, resolvedCurrency);
  }

  if (abs >= 1_000_000) return `${sign}${cfg.symbol}${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}${cfg.symbol}${(abs / 1_000).toFixed(1)}K`;
  return formatCurrency(amount, resolvedCurrency);
}

export function formatDate(
  dateString?: string,
  opts?: FormatDateOptions,
): string {
  if (!dateString) return 'TBD';
  try {
    const d = new Date(dateString);
    if (Number.isNaN(d.getTime())) return dateString;
    const { locale, timeZone } = resolveDateLocaleAndZone(opts);
    const formatted = new Intl.DateTimeFormat(locale, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      ...(timeZone ? { timeZone } : {}),
    }).format(d);
    return formatted.replace(/\bSept\b/g, 'Sep');
  } catch {
    return dateString;
  }
}

export function formatDateTime(
  dateString?: string,
  opts?: FormatDateOptions,
): string {
  if (!dateString) return 'TBD';
  try {
    const d = new Date(dateString);
    if (Number.isNaN(d.getTime())) return dateString;
    const { locale, timeZone } = resolveDateLocaleAndZone(opts);
    const formatted = new Intl.DateTimeFormat(locale, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      ...(timeZone ? { timeZone } : {}),
    }).format(d);
    return formatted.replace(/\bSept\b/g, 'Sep');
  } catch {
    return dateString;
  }
}

export function formatShortDate(
  dateString?: string,
  opts?: FormatDateOptions,
): string {
  if (!dateString) return '';
  try {
    const d = new Date(dateString);
    if (Number.isNaN(d.getTime())) return dateString;
    const { locale, timeZone } = resolveDateLocaleAndZone(opts);
    const formatted = new Intl.DateTimeFormat(locale, {
      month: 'short',
      day: 'numeric',
      ...(timeZone ? { timeZone } : {}),
    }).format(d);
    return formatted.replace(/\bSept\b/g, 'Sep');
  } catch {
    return dateString;
  }
}

export const formatDateShort = formatShortDate;

export function formatDateRange(
  startDate?: string,
  endDate?: string,
  opts?: FormatDateOptions,
): string {
  if (!startDate) return 'Dates TBD';
  if (!endDate || startDate === endDate) return formatDate(startDate, opts);
  try {
    const start = new Date(startDate);
    const end = new Date(endDate);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      return `${startDate} - ${endDate}`;
    }
    const { locale, timeZone } = resolveDateLocaleAndZone(opts);
    const monthFmt = new Intl.DateTimeFormat(locale, {
      month: 'short',
      ...(timeZone ? { timeZone } : {}),
    });
    const dayFmt = new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      ...(timeZone ? { timeZone } : {}),
    });
    const yearFmt = new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      ...(timeZone ? { timeZone } : {}),
    });

    const startMonth = monthFmt.format(start);
    const endMonth = monthFmt.format(end);
    const startDay = dayFmt.format(start);
    const endDay = dayFmt.format(end);
    const startYear = yearFmt.format(start);
    const endYear = yearFmt.format(end);

    if (startYear !== endYear) {
      return `${formatDate(startDate, opts)} - ${formatDate(endDate, opts)}`;
    }
    if (startMonth === endMonth) {
      return `${startMonth} ${startDay} - ${endDay}, ${endYear}`;
    }
    return `${startMonth} ${startDay} - ${endMonth} ${endDay}, ${endYear}`;
  } catch {
    return `${startDate} - ${endDate}`;
  }
}

export function getInitials(name?: string): string {
  if (!name) return 'U';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const CATEGORY_META: Record<
  ExpenseCategory,
  { label: string; emoji: string; color: string; bg: string }
> = {
  stay: {
    label: 'Stay & Accommodation',
    emoji: '🏨',
    color: 'var(--token-domain-colors-expense-category-food)',
    bg: 'var(--token-domain-colors-expense-category-food-background)',
  },
  food: {
    label: 'Food & Dining',
    emoji: '🍽️',
    color: 'var(--token-domain-colors-expense-category-stay)',
    bg: 'var(--token-domain-colors-expense-category-stay-background)',
  },
  transport: {
    label: 'Travel & Transport',
    emoji: '🚗',
    color: 'var(--token-domain-colors-expense-category-transport)',
    bg: 'var(--token-domain-colors-expense-category-transport-background)',
  },
  activity: {
    label: 'Activities & Tours',
    emoji: '🏄',
    color: 'var(--token-domain-colors-expense-category-activities)',
    bg: 'var(--token-domain-colors-expense-category-activities-background)',
  },
  shopping: {
    label: 'Shopping & Gear',
    emoji: '🛍️',
    color: 'var(--token-domain-colors-expense-category-entertainment)',
    bg: 'var(--token-domain-colors-expense-category-entertainment-background)',
  },
  entertainment: {
    label: 'Nightlife & Events',
    emoji: '🎉',
    color: 'var(--token-domain-colors-expense-category-shopping)',
    bg: 'var(--token-domain-colors-expense-category-shopping-background)',
  },
  groceries: {
    label: 'Groceries & Supplies',
    emoji: '🛒',
    color: 'var(--token-domain-colors-expense-category-utilities)',
    bg: 'var(--token-domain-colors-expense-category-utilities-background)',
  },
  health: {
    label: 'Health & Medical',
    emoji: '🏥',
    color: 'var(--token-domain-colors-expense-category-health)',
    bg: 'var(--token-domain-colors-expense-category-health-background)',
  },
  other: {
    label: 'General Expense',
    emoji: '💳',
    color: 'var(--token-domain-colors-expense-category-other)',
    bg: 'var(--token-domain-colors-expense-category-other-background)',
  },
};

export function getCategoryMeta(category?: string): {
  label: string;
  emoji: string;
  color: string;
  bg: string;
} {
  if (category && (category as ExpenseCategory) in CATEGORY_META) {
    return CATEGORY_META[category as ExpenseCategory];
  }
  return CATEGORY_META.other;
}
