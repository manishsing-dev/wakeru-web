import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { TokensShowcaseClient } from './TokensShowcaseClient';

export const metadata: Metadata = {
  title: 'Design System & Tokens Showcase | Wakeru Dev',
  description: 'Interactive showcase of all 14 theme presets and design system components.',
};

export default function DevTokensPage() {
  if (process.env.NODE_ENV === 'production') {
    notFound();
  }

  return <TokensShowcaseClient />;
}
