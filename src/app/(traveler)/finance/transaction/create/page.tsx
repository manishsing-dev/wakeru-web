import React from 'react';
import type { Metadata } from 'next';
import { TransactionCreateClient } from './TransactionCreateClient';

export const metadata: Metadata = {
  title: 'Create Transaction | Wakeru',
  description: 'Create a new personal finance income or expense transaction.',
};

export default function TransactionCreatePage() {
  return <TransactionCreateClient />;
}
