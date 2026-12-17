import { apiClient, ApiResponse } from './client';

export interface CounterpartyBalance {
  baseCurrency?: string;
  counterpartyId: string;
  counterpartyName: string;
  counterpartyEmail?: string;
  grossYouOwe: number;
  grossTheyOwe: number;
  settledPaid: number;
  settledReceived: number;
  netAmount: number;
  direction: 'you_owe' | 'owes_you' | 'settled';
  status: 'pending' | 'partially_paid' | 'paid';
  tripIds: string[];
}

export interface CurrencyBalances {
  totalTripSpend: number;
  totalPaid: number;
  myShare: number;
  grossOwedToYou: number;
  grossYouOwe: number;
  netReceivable: number;
  netPayable: number;
  netBalance: number;
  status: 'in_credit' | 'in_debt' | 'settled';
  pendingSettlementCount: number;
  activeOutgoingPaymentsCount: number;
  baseCurrency: string;
  counterparties: CounterpartyBalance[];
}

export type AuthoritativeBalances = { byCurrency?: CurrencyBalances[] } & (
  CurrencyBalances | {
    status: 'mixed';
    baseCurrency: null;
    netBalance: null;
    netPayable: null;
    netReceivable: null;
    totalTripSpend: null;
    totalPaid: null;
    myShare: null;
    grossOwedToYou: null;
    grossYouOwe: null;
    pendingSettlementCount: number;
    activeOutgoingPaymentsCount: number;
    counterparties: CounterpartyBalance[];
  }
);

export interface BalanceBreakdown {
  openingBalance: number;
  totalPaidByUser: number;
  userShareOfExpenses: number;
  amountOthersOweUser: number;
  amountUserOwesOthers: number;
  settledPaid: number;
  settledReceived: number;
  netBalance: number;
  formula: string;
  counterparties: CounterpartyBalance[];
}

export const ledgerApi = {
  getBalances: async (
    tripId?: string,
  ): Promise<ApiResponse<AuthoritativeBalances>> => {
    return apiClient.get('/ledger/balances', {
      params: tripId ? { tripId } : undefined,
    });
  },

  getBreakdown: async (): Promise<ApiResponse<BalanceBreakdown>> => {
    return apiClient.get('/ledger/breakdown');
  },
};
