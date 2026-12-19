import React from 'react';
import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/seo';
import DiscoverClientPage from './client-page';

export const metadata: Metadata = buildPageMetadata({
  title: 'Book Boutique Hotels, Villas & Local Experiences Direct | Wakeru Local',
  description:
    'Discover verified hotels, boutique villas, dining clubs, dive schools, and wanderlust local stays near you. Book direct with verified hosts and split stays effortlessly with Wakeru.',
  path: '/discover',
  keywords: [
    'hotel booking',
    'villa booking',
    'direct host stays',
    'zero commission hotel booking',
    'Wakeru Local',
    'wanderlust stays',
    'group stay booking',
  ],
});

export default function DiscoverPage() {
  return <DiscoverClientPage />;
}
