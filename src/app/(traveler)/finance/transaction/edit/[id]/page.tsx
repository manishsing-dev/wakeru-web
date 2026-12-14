import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import { TransactionEditClient } from './TransactionEditClient';
import { RouteLoadingView } from '@/components/common/RouteBoundaries';

export const metadata: Metadata = {
  title: 'Edit Transaction | Wakeru',
  description: 'Modify a personal finance transaction.',
};

export default async function TransactionEditPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return (
    <Suspense fallback={<RouteLoadingView />}>
      <TransactionEditClient transactionId={id} />
    </Suspense>
  );
}
