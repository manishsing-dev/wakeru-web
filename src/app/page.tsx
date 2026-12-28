import type { Metadata } from 'next';
import LandingPage from '@/landing/LandingPage';
import {
  DEFAULT_DESCRIPTION,
  buildLandingStructuredData,
  buildPageMetadata,
} from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Wakeru — Split Group Travel Expenses, Book Hotels Direct & Curate Wanderlust',
  description: DEFAULT_DESCRIPTION,
  path: '/',
  keywords: [
    'Wakeru',
    'group trip expense splitter',
    'direct hotel and villa booking',
    'wanderlust itinerary planner',
    'commission-free stays',
  ],
});

export default function HomePage() {
  const jsonLd = buildLandingStructuredData();

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <LandingPage />
    </>
  );
}
