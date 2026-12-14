import type { SplitMethod } from './trip.types';

export type SplitType =
  | 'EQUAL'
  | 'EXACT'
  | 'PERCENTAGE'
  | 'SHARES'
  | 'ITEMIZED';

export type ExpenseCategory =
  | 'food'
  | 'stay'
  | 'transport'
  | 'activity'
  | 'shopping'
  | 'health'
  | 'entertainment'
  | 'groceries'
  | 'other';

export interface ISplit {
  userId: string;
  displayName?: string;
  userName?: string;
  amountLocal?: number;
  amountBase?: number;
  amount: number;
  percentage?: number;
  shares?: number;
  isPaid?: boolean;
  paid?: boolean;
  paidAt?: string;
  paymentId?: string;
}

export interface IPayer {
  userId: string;
  userName?: string;
  amount: number;
}

export interface IExpenseLineItem {
  id: string;
  name: string;
  amount: number;
  quantity?: number;
  assignedUserIds: string[];
}

export interface IExpenseComment {
  _id: string;
  userId?: string;
  userName?: string;
  displayName?: string;
  text: string;
  createdAt: string;
}

export interface IExpense {
  _id: string;
  id?: string;
  tripId: string;
  stopId?: string;
  title: string;
  description?: string;
  category: ExpenseCategory;
  notes?: string;
  receiptImages?: string[];
  receiptUrl?: string;
  date: string;
  amountLocal?: number;
  amountBase?: number;
  amount: number;
  localCurrency?: string;
  baseCurrency?: string;
  currency: string;
  exchangeRateUsed?: number;
  exchangeRate?: number;
  convertedAmountBase?: number;
  paidBy: string;
  paidByName?: string;
  payers?: IPayer[];
  splitMethod?: SplitMethod;
  splitType?: SplitType;
  splits?: ISplit[];
  splitCount?: number;
  commentCount?: number;
  attachmentCount?: number;
  youArePayer?: boolean;
  yourShare?: {
    amountLocal: number;
    amountBase: number;
    isPaid: boolean;
  } | null;
  lineItems?: IExpenseLineItem[];
  comments?: IExpenseComment[];
  isSettled?: boolean;
  isArchived?: boolean;
  addedBy?: string;
  editedBy?: string;
  editedAt?: string;
  receiptHash?: string;
  receiptNumber?: string;
  receiptMerchant?: string;
  receiptDate?: string;
  ocrParserVersion?: string;
  location?: {
    lat?: number;
    lng?: number;
    latitude?: number;
    longitude?: number;
    name?: string;
    address?: string;
    placeName?: string;
    city?: string;
    country?: string;
    source?: 'gps' | 'manual' | 'unavailable';
  };
  createdAt: string;
  updatedAt: string;
}

export interface ExpenseSummary {
  totalAmount: number;
  categoryBreakdown: Record<string, number>;
  myTotalPaid: number;
  myTotalShare: number;
  myNetBalance: number;
}
