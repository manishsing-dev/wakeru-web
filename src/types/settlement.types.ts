export type PaymentStatus =
  | 'pending'
  | 'initiated'
  | 'confirmed'
  | 'disputed'
  | 'rejected';

export type SettlementStatus =
  | 'PENDING'
  | 'INITIATED'
  | 'CONFIRMED'
  | 'DISPUTED'
  | 'CANCELLED'
  | PaymentStatus;

export interface ISettlementTransaction {
  _id?: string;
  id: string;
  from?: string;
  fromName?: string;
  fromUserId: string;
  fromUserName: string;
  to?: string;
  toName?: string;
  toUserId: string;
  toUserName: string;
  toUserUpi?: string;
  amountBase?: number;
  claimedAmountBase?: number;
  baseCurrency?: string;
  amount: number;
  currency: string;
  status: SettlementStatus;
  paymentMethod?: 'UPI' | 'CASH' | 'BANK_TRANSFER' | 'CARD';
  upiDeepLink?: string;
  paymentId?: string;
  transactionRef?: string;
  initiatedAt?: string;
  confirmedAt?: string;
  notes?: string;
  claimId?: string | null;
  version?: number;
}

export interface ISettlement {
  _id: string;
  id?: string;
  tripId: string;
  baseCurrency?: string;
  currency: string;
  transactions: ISettlementTransaction[];
  totalTransactions?: number;
  totalSettlementVolume: number;
  isFullySettled: boolean;
  isStale?: boolean;
  calculatedAt?: string;
  createdAt?: string;
  updatedAt: string;
}

export interface MemberBalance {
  userId: string;
  userName: string;
  displayName?: string;
  avatarUrl?: string;
  totalPaid: number;
  totalShare: number;
  netBalance: number;
}

export interface ISettlementSummary {
  tripId: string;
  baseCurrency?: string;
  totalSpent?: number;
  totalTransactions?: number;
  pendingCount?: number;
  initiatedCount?: number;
  confirmedCount?: number;
  disputedCount?: number;
  isFullySettled?: boolean;
  memberBalances?: MemberBalance[];
}
