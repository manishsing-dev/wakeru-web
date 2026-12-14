import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import { OrganizationPortfolioClient } from './OrganizationPortfolioClient';
import { RouteLoadingView } from '@/components/common/RouteBoundaries';

export const metadata: Metadata = {
  title: 'Operator Portfolio | Wakeru',
  description: 'View verified hospitality group properties and ratings.',
};

export default async function OrganizationPortfolioPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  return (
    <Suspense fallback={<RouteLoadingView />}>
      <OrganizationPortfolioClient slug={slug} />
    </Suspense>
  );
}
