import React from 'react';
import type { Metadata } from 'next';
import { BankingClient } from './BankingClient';

export const metadata: Metadata = {
  title: 'Banking & UPI Details | Wakeru',
  description: 'Manage your UPI VPA and bank account details for settlements.',
};

export default function BankingPage() {
  return <BankingClient />;
}
