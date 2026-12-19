import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import { CommunityBlueprintDetailClient } from './CommunityBlueprintDetailClient';
import { RouteLoadingView } from '@/components/common/RouteBoundaries';
import { buildPageMetadata } from '@/lib/seo';

function humanizeSlug(slug: string): string {
  return decodeURIComponent(slug)
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const label = humanizeSlug(slug);
  return buildPageMetadata({
    title: `${label} — Wanderlust Itinerary Blueprint`,
    description: `Inspect the ${label} day-by-day travel itinerary, stops, and estimated group budget on Wakeru, and clone it to your trip in one click.`,
    path: `/community/${encodeURIComponent(slug)}`,
    keywords: [label, 'wanderlust itinerary', 'group trip blueprint', 'Wakeru itinerary'],
  });
}

export default async function CommunityBlueprintDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  return (
    <Suspense fallback={<RouteLoadingView />}>
      <CommunityBlueprintDetailClient slug={slug} />
    </Suspense>
  );
}
