import React from 'react';
import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/seo';
import { CommunityPlansClient } from './CommunityPlansClient';

export const metadata: Metadata = buildPageMetadata({
  title: 'Wanderlust Community Blueprints & Group Itineraries',
  description:
    'Explore curated wanderlust trip itineraries, hotel stay recommendations, daily stops, and shared budget blueprints created by Wakeru travelers.',
  path: '/community',
  keywords: [
    'wanderlust itineraries',
    'community travel blueprints',
    'group trip budget template',
    'travel route planner',
  ],
});

export default function CommunityPlansPage() {
  return <CommunityPlansClient />;
}
