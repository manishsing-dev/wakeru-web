import React from 'react';
import type { Metadata } from 'next';
import { FinanceTransactionsClient } from './FinanceTransactionsClient';

export const metadata: Metadata = {
  title: 'Transactions | Wakeru',
  description: 'Filter and search all personal and trip transactions.',
};

export default function FinanceTransactionsPage() {
  return <FinanceTransactionsClient />;
}
