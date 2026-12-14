import React from 'react';
import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/seo';
import { PlansClient } from './PlansClient';

export const metadata: Metadata = buildPageMetadata({
  title: 'Membership Plans — Wakeru Drifter & Explorer',
  description:
    'Start free with unlimited trips and group expense splitting, or upgrade to Wakeru Explorer for AI receipt scanning, spending insights, and wanderlust stories.',
  path: '/plans',
  keywords: [
    'Wakeru plans',
    'Wakeru Explorer',
    'group travel app pricing',
  ],
});

export default function PlansPage() {
  return <PlansClient />;
}
