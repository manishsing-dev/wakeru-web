import React from 'react';
import type { Metadata } from 'next';
import { FinanceBudgetClient } from './FinanceBudgetClient';

export const metadata: Metadata = {
  title: 'Budget Planner | Wakeru',
  description: 'Set overall monthly and category budgets for personal finance.',
};

export default function FinanceBudgetPage() {
  return <FinanceBudgetClient />;
}
