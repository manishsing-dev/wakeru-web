import type { Metadata } from 'next';
import React, { Suspense } from 'react';
import { OAuthConsentClient } from './OAuthConsentClient';
import { McpReviewLoading } from '@/features/mcp/components/McpReviewFrame';

export const dynamic = 'force-dynamic';

export function generateMetadata(): Metadata {
  return {
    title: 'Authorize MCP Client | Wakeru',
    description:
      'Review and approve scoped AI client access to your Wakeru trips and itineraries.',
  };
}

export default function OAuthAuthorizePage() {
  return (
    <Suspense fallback={<McpReviewLoading kind="connection" />}>
      <OAuthConsentClient />
    </Suspense>
  );
}
