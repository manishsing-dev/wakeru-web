import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import { ReviewDetailClient } from './ReviewDetailClient';
import { RouteLoadingView } from '@/components/common/RouteBoundaries';

export const metadata: Metadata = {
  title: 'Review Detail | Wakeru',
  description: 'View complete details and attachments of a feedback item.',
};

export default async function ReviewDetailPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string }>;
}) {
  const query = await searchParams;

  return (
    <Suspense fallback={<RouteLoadingView />}>
      <ReviewDetailClient reviewId={query.id} />
    </Suspense>
  );
}
