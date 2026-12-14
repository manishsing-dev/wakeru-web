import type { Metadata } from 'next';
import React from 'react';
import { ExpensesTabClient } from './ExpensesTabClient';

export function generateMetadata(): Metadata {
  return {
    title: 'Trip Splits & Expenses | Wakeru',
    description:
      'Review shared group expenses across all trips, filter by owed/paid status, and create or scan new bills.',
  };
}

export default function ExpensesPage() {
  return <ExpensesTabClient />;
}
