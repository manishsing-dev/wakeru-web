import type {
  IExpenseLineItem,
  ISplit,
  SplitType,
} from '@/types/expense.types';

export type CurrencyCode = string;

export interface CurrencyConfig {
  code: CurrencyCode;
  symbol: string;
  decimals: number;
  minorUnitName: string;
}

export interface Money {
  amountMinor: number;
  currency: CurrencyCode;
}

export interface SplitShare {
  userId: string;
  displayName: string;
  amountMinor: number;
  percentage?: number;
  shares?: number;
}

export function getExpenseSplitPresentation(
  split: Partial<
    Pick<ISplit, 'displayName' | 'userName' | 'amountLocal' | 'amountBase' | 'amount'>
  >,
  index: number,
): { name: string; amount: number } {
  return {
    name: split.displayName || split.userName || `Participant ${index + 1}`,
    amount: split.amountLocal ?? split.amountBase ?? split.amount ?? 0,
  };
}

export const CURRENCY_CONFIGS: Record<string, CurrencyConfig> = {
  INR: { code: 'INR', symbol: '₹', decimals: 2, minorUnitName: 'paise' },
  USD: { code: 'USD', symbol: '$', decimals: 2, minorUnitName: 'cents' },
  EUR: { code: 'EUR', symbol: '€', decimals: 2, minorUnitName: 'cents' },
  GBP: { code: 'GBP', symbol: '£', decimals: 2, minorUnitName: 'pence' },
  AED: { code: 'AED', symbol: 'AED', decimals: 2, minorUnitName: 'fils' },
  THB: { code: 'THB', symbol: '฿', decimals: 2, minorUnitName: 'satang' },
  SGD: { code: 'SGD', symbol: 'S$', decimals: 2, minorUnitName: 'cents' },
  AUD: { code: 'AUD', symbol: 'A$', decimals: 2, minorUnitName: 'cents' },
  CAD: { code: 'CAD', symbol: 'C$', decimals: 2, minorUnitName: 'cents' },
  JPY: { code: 'JPY', symbol: '¥', decimals: 0, minorUnitName: 'yen' },
  KWD: { code: 'KWD', symbol: 'KD', decimals: 3, minorUnitName: 'fils' },
};

const CURRENCY_DECIMALS_FALLBACK_CACHE = new Map<string, number>();

function resolveIsoCurrencyDecimals(currencyCode: string): number {
  const cached = CURRENCY_DECIMALS_FALLBACK_CACHE.get(currencyCode);
  if (cached !== undefined) return cached;
  let decimals = 2;
  try {
    const resolved = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currencyCode,
    }).resolvedOptions().maximumFractionDigits;
    if (typeof resolved === 'number' && Number.isInteger(resolved) && resolved >= 0 && resolved <= 4) {
      decimals = resolved;
    }
  } catch {
    decimals = 2;
  }
  CURRENCY_DECIMALS_FALLBACK_CACHE.set(currencyCode, decimals);
  return decimals;
}

export function getCurrencyConfig(currency: CurrencyCode = 'INR'): CurrencyConfig {
  const upper = (currency || 'INR').toUpperCase();
  return CURRENCY_CONFIGS[upper] || {
    code: upper,
    symbol: upper,
    decimals: resolveIsoCurrencyDecimals(upper),
    minorUnitName: 'units',
  };
}

export function toMinorUnits(
  majorAmount: number | string,
  currency: CurrencyCode = 'INR',
): number {
  if (majorAmount === null || majorAmount === undefined || majorAmount === '') {
    return 0;
  }

  const { decimals } = getCurrencyConfig(currency);
  if (decimals === 0) {
    const parsed = typeof majorAmount === 'string'
      ? parseFloat(majorAmount.replace(/,/g, ''))
      : majorAmount;
    return Math.round(parsed || 0);
  }

  const value = typeof majorAmount === 'number'
    ? majorAmount.toString()
    : majorAmount.replace(/,/g, '').trim();
  const isNegative = value.startsWith('-');
  const normalized = isNegative ? value.slice(1) : value;
  const [integerPart = '0', rawDecimalPart = ''] = normalized.split('.');
  const decimalPart = rawDecimalPart.length < decimals
    ? rawDecimalPart.padEnd(decimals, '0')
    : rawDecimalPart.slice(0, decimals);
  const result = parseInt(integerPart + decimalPart, 10) || 0;
  return isNegative ? -result : result;
}

export function toMajorUnits(
  minorAmount: number,
  currency: CurrencyCode = 'INR',
): number {
  const { decimals } = getCurrencyConfig(currency);
  return decimals === 0 ? minorAmount : minorAmount / 10 ** decimals;
}

export function minorUnitsToMajor(
  minorAmount?: string | number | bigint | null,
  currency: CurrencyCode = 'INR',
): number {
  if (minorAmount === undefined || minorAmount === null || minorAmount === '') return 0;
  const { decimals } = getCurrencyConfig(currency);
  const divisor = 10 ** decimals;

  if (typeof minorAmount === 'bigint') {
    if (decimals === 0) return Number(minorAmount);
    const factor = BigInt(divisor);
    const neg = minorAmount < BigInt(0);
    const abs = neg ? -minorAmount : minorAmount;
    const whole = abs / factor;
    const frac = abs % factor;
    const str = `${neg ? '-' : ''}${whole.toString()}.${frac.toString().padStart(decimals, '0')}`;
    return Number(str);
  }

  const raw = String(minorAmount).trim();
  if (/^-?\d+$/.test(raw)) {
    return minorUnitsToMajor(BigInt(raw), currency);
  }
  const num = Number(raw);
  if (!Number.isFinite(num)) return 0;
  return decimals === 0 ? num : num / divisor;
}

type ParsedDecimal = { coeff: bigint; scale: number };

function parseFiniteDecimal(value: number): ParsedDecimal {
  const str = value.toString().trim();
  const [mantissa = '0', expStr] = str.split(/[eE]/);
  const exp = expStr ? Number.parseInt(expStr, 10) : 0;
  const neg = mantissa.startsWith('-');
  const unsigned = neg ? mantissa.slice(1) : mantissa;
  const [intPart = '0', fracPart = ''] = unsigned.split('.');
  const digits = `${intPart}${fracPart}`.replace(/^0+(?=\d)/, '') || '0';
  const rawScale = fracPart.length - exp;
  if (rawScale < 0) {
    const padded = `${digits}${'0'.repeat(-rawScale)}`;
    return { coeff: BigInt(neg ? `-${padded}` : padded), scale: 0 };
  }
  return { coeff: BigInt(neg ? `-${digits}` : digits), scale: rawScale };
}

function pow10BigInt(exp: number): bigint {
  return exp <= 0 ? BigInt(1) : BigInt(`1${'0'.repeat(exp)}`);
}

function roundHalfUpMajorToMinor(majorAmount: number, decimals: number): number {
  if (!Number.isFinite(majorAmount)) return 0;
  const { coeff, scale } = parseFiniteDecimal(majorAmount);
  if (coeff <= BigInt(0)) return 0;
  const diff = decimals - scale;
  if (diff >= 0) {
    return Number(coeff * pow10BigInt(diff));
  }
  const denom = pow10BigInt(-diff);
  const q = coeff / denom;
  const r = coeff % denom;
  return Number(r * BigInt(2) >= denom ? q + BigInt(1) : q);
}

function convertMinorHalfUp(
  localMinor: number,
  localDecimals: number,
  exchangeRate: number,
  baseDecimals: number,
): number {
  if (!Number.isFinite(exchangeRate) || exchangeRate <= 0 || localMinor <= 0) return 0;
  const parsedRate = parseFiniteDecimal(exchangeRate);
  const numerator = BigInt(localMinor) * parsedRate.coeff * pow10BigInt(baseDecimals);
  const denom = pow10BigInt(localDecimals + parsedRate.scale);
  const q = numerator / denom;
  const r = numerator % denom;
  return Number(r * BigInt(2) >= denom ? q + BigInt(1) : q);
}

function roundedMinorUnits(
  majorAmount: number,
  currency: CurrencyCode,
): number {
  return roundHalfUpMajorToMinor(majorAmount, getCurrencyConfig(currency).decimals);
}

export function createMoney(
  majorAmount: number | string,
  currency: CurrencyCode = 'INR',
): Money {
  return {
    amountMinor: toMinorUnits(majorAmount, currency),
    currency: currency.toUpperCase(),
  };
}

export function addMoney(a: Money, b: Money): Money {
  if (a.currency !== b.currency) {
    throw new Error(`Cannot add mismatched currencies: ${a.currency} and ${b.currency}`);
  }
  return { amountMinor: a.amountMinor + b.amountMinor, currency: a.currency };
}

export function subtractMoney(a: Money, b: Money): Money {
  if (a.currency !== b.currency) {
    throw new Error(`Cannot subtract mismatched currencies: ${a.currency} and ${b.currency}`);
  }
  return { amountMinor: a.amountMinor - b.amountMinor, currency: a.currency };
}

export function multiplyMoney(money: Money, multiplier: number): Money {
  return {
    amountMinor: Math.round(money.amountMinor * multiplier),
    currency: money.currency,
  };
}

export function splitEqual(
  totalMinor: number,
  members: Array<{ userId: string; displayName: string }>,
): SplitShare[] {
  const count = members.length;
  if (count === 0) return [];

  const quotient = Math.floor(totalMinor / count);
  const remainder = totalMinor % count;
  return members.map((member, index) => ({
    userId: member.userId,
    displayName: member.displayName,
    amountMinor: quotient + (index < remainder ? 1 : 0),
  }));
}

export function splitByPercentage(
  totalMinor: number,
  members: Array<{ userId: string; displayName: string; percentage: number }>,
): SplitShare[] {
  if (members.length === 0) return [];

  const totalPct = members.reduce((sum, m) => sum + (Number.isFinite(m.percentage) ? m.percentage : 0), 0);
  const isBalanced = Math.abs(totalPct - 100) <= 0.05;

  // WAK-11: Do not redistribute unallocated delta across members while entered percentages do not sum to 100%
  if (!isBalanced) {
    return members.map((member) => ({
      userId: member.userId,
      displayName: member.displayName,
      percentage: member.percentage,
      amountMinor: Math.max(0, Math.round((totalMinor * member.percentage) / 100)),
    }));
  }

  const shares = members.map((member) => {
    const exact = (totalMinor * member.percentage) / 100;
    return {
      ...member,
      amountMinor: Math.floor(exact),
      fraction: exact % 1,
    };
  });
  const delta = totalMinor - shares.reduce((sum, share) => sum + share.amountMinor, 0);
  const remainderOrder = shares
    .map((share, index) => ({ index, fraction: share.fraction }))
    .sort((a, b) => b.fraction - a.fraction);

  for (let index = 0; index < delta; index += 1) {
    const target = remainderOrder[index % remainderOrder.length].index;
    shares[target].amountMinor += 1;
  }

  return shares.map(({ userId, displayName, percentage, amountMinor }) => ({
    userId,
    displayName,
    percentage,
    amountMinor,
  }));
}

export function splitByShares(
  totalMinor: number,
  members: Array<{ userId: string; displayName: string; shares: number }>,
): SplitShare[] {
  const totalShares = members.reduce((sum, member) => sum + (member.shares || 1), 0);
  if (totalShares === 0 || members.length === 0) return [];

  const shares = members.map((member) => {
    const count = member.shares || 1;
    const exact = (totalMinor * count) / totalShares;
    return {
      userId: member.userId,
      displayName: member.displayName,
      shares: count,
      amountMinor: Math.floor(exact),
      fraction: exact % 1,
    };
  });
  const delta = totalMinor - shares.reduce((sum, share) => sum + share.amountMinor, 0);
  const remainderOrder = shares
    .map((share, index) => ({ index, fraction: share.fraction }))
    .sort((a, b) => b.fraction - a.fraction);

  for (let index = 0; index < delta; index += 1) {
    const target = remainderOrder[index % remainderOrder.length].index;
    shares[target].amountMinor += 1;
  }

  return shares.map(({ userId, displayName, shares: count, amountMinor }) => ({
    userId,
    displayName,
    shares: count,
    amountMinor,
  }));
}

export function validateExactSplit(
  totalMinor: number,
  shares: Array<{ userId: string; amountMinor: number }>,
): { isValid: boolean; differenceMinor: number } {
  const sum = shares.reduce((total, share) => total + share.amountMinor, 0);
  return { isValid: sum === totalMinor, differenceMinor: totalMinor - sum };
}

export function formatMoney(
  amountMinor: number,
  currency: CurrencyCode = 'INR',
): string {
  const config = getCurrencyConfig(currency);
  const major = toMajorUnits(amountMinor, currency);
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: config.code,
      minimumFractionDigits: config.decimals,
      maximumFractionDigits: config.decimals,
    }).format(major);
  } catch {
    return `${config.symbol}${major.toFixed(config.decimals)}`;
  }
}

export type ExpenseSplitMethod = 'equal' | 'percentage' | 'exact' | 'shares' | 'personal';

export interface ExpenseSplitMember {
  userId: string;
  displayName: string;
  percentage?: number;
  amountLocal?: number;
  shares?: number;
}

export interface ExpenseSplitMinor {
  userId: string;
  displayName: string;
  amountLocalMinor: number;
  amountBaseMinor: number;
  percentage?: number;
  shares?: number;
  isPaid: boolean;
}

export interface ExpenseSplitParams {
  amountLocal: number;
  exchangeRate: number;
  splitMethod: ExpenseSplitMethod;
  payerId: string;
  localCurrency?: CurrencyCode;
  baseCurrency?: CurrencyCode;
  memberIds?: string[];
  members?: ExpenseSplitMember[];
  allTripMembers?: Array<{ userId: string; displayName: string }>;
}

/** Allocate minor units by largest remainder using exact decimal scaling (matches Decimal backend). */
export function allocateMinorUnits(total: number, weights: number[]): number[] {
  if (
    !Number.isSafeInteger(total) ||
    total < 0 ||
    weights.length === 0 ||
    weights.some(weight => !Number.isFinite(weight) || weight < 0)
  ) {
    return weights.map(() => 0);
  }
  const parsed = weights.map(parseFiniteDecimal);
  const maxScale = parsed.reduce((max, p) => (p.scale > max ? p.scale : max), 0);
  const scaledWeights = parsed.map(p => p.coeff * pow10BigInt(maxScale - p.scale));
  const sum = scaledWeights.reduce((acc, w) => acc + w, BigInt(0));
  if (sum <= BigInt(0)) return weights.map(() => 0);

  const totalBig = BigInt(total);
  const entries = scaledWeights.map((weight, index) => {
    const product = totalBig * weight;
    return {
      index,
      amount: Number(product / sum),
      remainder: product % sum,
    };
  });
  const remaining = total - entries.reduce((acc, entry) => acc + entry.amount, 0);
  const order = [...entries].sort((a, b) => {
    if (b.remainder > a.remainder) return 1;
    if (b.remainder < a.remainder) return -1;
    return a.index - b.index;
  });
  for (let i = 0; i < remaining; i++) order[i % order.length].amount++;
  return entries.map(entry => entry.amount);
}

export function calculateExpenseSplitsMinor(
  params: ExpenseSplitParams,
): ExpenseSplitMinor[] {
  const {
    amountLocal,
    exchangeRate = 1,
    splitMethod,
    payerId,
    localCurrency = 'INR',
    baseCurrency = 'INR',
    memberIds = [],
    members = [],
    allTripMembers = [],
  } = params;
  const totalMinor = roundedMinorUnits(amountLocal, localCurrency);
  if (amountLocal <= 0) return [];

  const localDecimals = getCurrencyConfig(localCurrency).decimals;
  const baseDecimals = getCurrencyConfig(baseCurrency).decimals;
  const baseAmount = (localMinor: number) =>
    convertMinorHalfUp(localMinor, localDecimals, exchangeRate, baseDecimals);
  const makeSplit = (
    userId: string,
    displayName: string,
    amountLocalMinor: number,
    extra: Pick<ExpenseSplitMinor, 'percentage' | 'shares'> = {},
  ): ExpenseSplitMinor => ({
    userId,
    displayName,
    amountLocalMinor,
    amountBaseMinor: baseAmount(amountLocalMinor),
    ...extra,
    isPaid: userId === payerId,
  });

  const calculate = (): ExpenseSplitMinor[] => {
    switch (splitMethod) {
      case 'personal': {
        const payer = allTripMembers.find((member) => member.userId === payerId);
        return [makeSplit(payerId, payer?.displayName || 'Payer', totalMinor)];
      }
      case 'equal': {
        const uniqueIds = [...new Set(memberIds)];
        if (uniqueIds.length === 0) return [];
        const amounts = allocateMinorUnits(totalMinor, uniqueIds.map(() => 1));
        return uniqueIds.map((userId, index) => {
          const member = allTripMembers.find((item) => item.userId === userId);
          return makeSplit(
            userId,
            member?.displayName || 'Member',
            amounts[index],
          );
        });
      }
      case 'percentage': {
        const weights = members.map(member => member.percentage || 0);
        const valid = Math.abs(weights.reduce((a, b) => a + b, 0) - 100) <= 0.01 && weights.every(weight => weight >= 0);
        const amounts = valid ? allocateMinorUnits(totalMinor, weights) : weights.map(weight => Math.round(totalMinor * weight / 100));
        return members.map((member, index) => {
          const percentage = member.percentage || 0;
          const amountLocalMinor = amounts[index];
          return makeSplit(member.userId, member.displayName, amountLocalMinor, { percentage });
        });
      }
      case 'exact':
        return members.map((member) => makeSplit(
          member.userId,
          member.displayName,
          roundedMinorUnits(member.amountLocal || 0, localCurrency),
        ));
      case 'shares': {
        if (members.length === 0) return [];
        const totalShares = members.reduce(
          (sum, member) => sum + (member.shares && member.shares > 0 ? member.shares : 1),
          0,
        );
        if (totalShares <= 0) return [];
        const amounts = allocateMinorUnits(totalMinor, members.map(member => member.shares && member.shares > 0 ? member.shares : 1));
        return members.map((member, index) => {
          const shares = member.shares && member.shares > 0 ? member.shares : 1;
          const amountLocalMinor = amounts[index];
          return makeSplit(member.userId, member.displayName, amountLocalMinor, { shares });
        });
      }
      default:
        return [];
    }
  };
  const splits = calculate();
  const localAmounts = splits.map(split => split.amountLocalMinor);
  // Invalid/incomplete drafts retain their amounts rather than appearing balanced.
  if (localAmounts.reduce((a, b) => a + b, 0) !== totalMinor) return splits;
  const baseAmounts = allocateMinorUnits(baseAmount(totalMinor), localAmounts);
  return splits.map((split, index) => ({ ...split, amountBaseMinor: baseAmounts[index] }));
}

export function validateSplitInputs(params: {
  amountLocal: number;
  splitMethod: ExpenseSplitMethod;
  localCurrency?: CurrencyCode;
  members?: ExpenseSplitMember[];
}): { isValid: boolean; error?: string } {
  const { amountLocal, splitMethod, localCurrency = 'INR', members = [] } = params;
  if (amountLocal <= 0) {
    return { isValid: false, error: 'Expense amount must be greater than zero.' };
  }

  if (splitMethod === 'percentage') {
    const totalPercentage = members.reduce((sum, member) => sum + (member.percentage || 0), 0);
    if (Math.abs(totalPercentage - 100) > 0.01) {
      return {
        isValid: false,
        error: `Percentages must add up to 100% (currently ${totalPercentage}%).`,
      };
    }
  }

  if (splitMethod === 'exact') {
    const totalExactMinor = members.reduce(
      (sum, member) => sum + roundedMinorUnits(member.amountLocal || 0, localCurrency),
      0,
    );
    if (totalExactMinor !== roundedMinorUnits(amountLocal, localCurrency)) {
      return {
        isValid: false,
        error: `Exact amounts must equal total expense amount (${amountLocal}).`,
      };
    }
  }

  return { isValid: true };
}

export interface MemberBalance {
  userId: string;
  displayName: string;
  netBalance: number;
}

export interface SettlementTransaction {
  fromUserId: string;
  fromDisplayName: string;
  toUserId: string;
  toDisplayName: string;
  amount: number;
}

export function simplifyDebtsNative(balances: MemberBalance[]): SettlementTransaction[] {
  const debtors = balances
    .filter((balance) => balance.netBalance < -0.009)
    .map((balance) => ({ ...balance, amount: Math.abs(balance.netBalance) }))
    .sort((a, b) => b.amount - a.amount);
  const creditors = balances
    .filter((balance) => balance.netBalance > 0.009)
    .map((balance) => ({ ...balance, amount: balance.netBalance }))
    .sort((a, b) => b.amount - a.amount);

  const transactions: SettlementTransaction[] = [];
  let debtorIndex = 0;
  let creditorIndex = 0;

  while (debtorIndex < debtors.length && creditorIndex < creditors.length) {
    const debtor = debtors[debtorIndex];
    const creditor = creditors[creditorIndex];
    const settleAmount = Math.min(debtor.amount, creditor.amount);
    const roundedAmount = Math.round((settleAmount + Number.EPSILON) * 100) / 100;

    if (roundedAmount > 0) {
      transactions.push({
        fromUserId: debtor.userId,
        fromDisplayName: debtor.displayName,
        toUserId: creditor.userId,
        toDisplayName: creditor.displayName,
        amount: roundedAmount,
      });
    }

    debtor.amount -= settleAmount;
    creditor.amount -= settleAmount;
    if (debtor.amount < 0.01) debtorIndex += 1;
    if (creditor.amount < 0.01) creditorIndex += 1;
  }

  return transactions;
}

export interface UserSplitDraft {
  userId: string;
  userName: string;
  selected: boolean;
  customAmount?: number;
  percentage?: number;
  shares?: number;
}

function toWebSplits(
  splits: ExpenseSplitMinor[],
  currency: CurrencyCode,
): ISplit[] {
  return splits.map((split) => ({
    userId: split.userId,
    userName: split.displayName,
    amount: toMajorUnits(split.amountLocalMinor, currency),
    percentage: split.percentage,
    shares: split.shares,
    paid: split.isPaid,
  }));
}

export function calculateSplits(
  totalAmount: number,
  users: UserSplitDraft[],
  splitType: SplitType,
): ISplit[] {
  const selected = users.filter((user) => user.selected);
  if (selected.length === 0 || totalAmount <= 0) return [];

  const methodByType: Record<SplitType, ExpenseSplitMethod> = {
    EQUAL: 'equal',
    EXACT: 'exact',
    PERCENTAGE: 'percentage',
    SHARES: 'shares',
    ITEMIZED: 'equal',
  };
  const method = methodByType[splitType];
  const result = calculateExpenseSplitsMinor({
    amountLocal: totalAmount,
    exchangeRate: 1,
    splitMethod: method,
    payerId: '',
    memberIds: selected.map((user) => user.userId),
    members: selected.map((user) => ({
      userId: user.userId,
      displayName: user.userName,
      amountLocal: user.customAmount,
      percentage: user.percentage,
      shares: user.shares,
    })),
    allTripMembers: selected.map((user) => ({
      userId: user.userId,
      displayName: user.userName,
    })),
  });
  return toWebSplits(result, 'INR');
}

export function calculateEqualSplits(
  totalAmount: number,
  selectedUserIds: string[],
  members: Array<{ userId: string; name?: string }>,
): ISplit[] {
  return calculateSplits(
    totalAmount,
    members.map((member) => ({
      userId: member.userId,
      userName: member.name || member.userId,
      selected: selectedUserIds.includes(member.userId),
    })),
    'EQUAL',
  );
}

export function calculateExactSplits(
  totalAmount: number,
  exactAmounts: Record<string, number>,
  members: Array<{ userId: string; name?: string }>,
): ISplit[] {
  return calculateSplits(
    totalAmount,
    members.map((member) => ({
      userId: member.userId,
      userName: member.name || member.userId,
      selected: (exactAmounts[member.userId] || 0) > 0,
      customAmount: exactAmounts[member.userId] || 0,
    })),
    'EXACT',
  );
}

export function calculatePercentageSplits(
  totalAmount: number,
  percentages: Record<string, number>,
  members: Array<{ userId: string; name?: string }>,
): ISplit[] {
  return calculateSplits(
    totalAmount,
    members.map((member) => ({
      userId: member.userId,
      userName: member.name || member.userId,
      selected: (percentages[member.userId] || 0) > 0,
      percentage: percentages[member.userId] || 0,
    })),
    'PERCENTAGE',
  );
}

export function calculateSharesSplits(
  totalAmount: number,
  shares: Record<string, number>,
  members: Array<{ userId: string; name?: string }>,
): ISplit[] {
  return calculateSplits(
    totalAmount,
    members.map((member) => ({
      userId: member.userId,
      userName: member.name || member.userId,
      selected: (shares[member.userId] || 0) > 0,
      shares: shares[member.userId] || 1,
    })),
    'SHARES',
  );
}

export function calculateItemizedSplits(
  lineItems: IExpenseLineItem[],
  members?: Array<{ userId: string; name?: string }>,
  taxAmount = 0,
  tipAmount = 0,
  currency: CurrencyCode = 'INR',
): ISplit[] {
  const memberTotals = new Map<string, number>();
  let subtotal = 0;
  for (const item of lineItems) {
    if (item.assignedUserIds.length === 0) continue;
    subtotal += item.amount;
    const share = item.amount / item.assignedUserIds.length;
    for (const userId of item.assignedUserIds) {
      memberTotals.set(userId, (memberTotals.get(userId) || 0) + share);
    }
  }

  if (memberTotals.size === 0) return [];

  const totalMinor = roundedMinorUnits(subtotal + taxAmount + tipAmount, currency);
  const extraRatio = subtotal > 0 ? (taxAmount + tipAmount) / subtotal : 0;
  const entries = [...memberTotals.entries()].map(([userId, baseShare]) => {
    const exactMinor = toMinorUnits(baseShare * (1 + extraRatio), currency);
    const rawExact =
      baseShare * (1 + extraRatio) * 10 ** getCurrencyConfig(currency).decimals;
    return {
      userId,
      amountMinor: Math.floor(rawExact),
      fraction: rawExact - Math.floor(rawExact),
      fallbackMinor: exactMinor,
    };
  });

  const delta =
    totalMinor - entries.reduce((sum, entry) => sum + entry.amountMinor, 0);
  const order = entries
    .map((entry, index) => ({ index, fraction: entry.fraction }))
    .sort((a, b) => b.fraction - a.fraction);

  for (let i = 0; i < Math.abs(delta); i += 1) {
    const target = order[i % order.length].index;
    entries[target].amountMinor += delta >= 0 ? 1 : -1;
  }

  return entries.map((entry) => ({
    userId: entry.userId,
    userName:
      members?.find((member) => member.userId === entry.userId)?.name ||
      entry.userId,
    amount: toMajorUnits(entry.amountMinor, currency),
    paid: false,
  }));
}
