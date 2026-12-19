import React from 'react';
import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/seo';
import DiscoverClientPage from '../discover/client-page';

export const metadata: Metadata = buildPageMetadata({
  title: 'Explore Wanderlust Stays, Hotels & Group Experiences',
  description:
    'Browse verified local hotels, beachfront villas, guided adventures, and dining spots on Wakeru.',
  path: '/explore',
  keywords: [
    'explore wanderlust hotels',
    'boutique stays',
    'group travel booking',
    'Wakeru experiences',
  ],
});

export default function ExploreAliasPage() {
  return <DiscoverClientPage />;
}
