import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import { TransactionDetailsClient } from './TransactionDetailsClient';
import { RouteLoadingView } from '@/components/common/RouteBoundaries';

export const metadata: Metadata = {
  title: 'Transaction Details | Wakeru',
  description: 'Inspect transaction metadata, lending repayments, and actions.',
};

export default async function TransactionDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return (
    <Suspense fallback={<RouteLoadingView />}>
      <TransactionDetailsClient transactionId={id} />
    </Suspense>
  );
}
