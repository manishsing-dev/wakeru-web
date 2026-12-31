import React, { Suspense } from 'react';
import { McpActionApprovalClient } from './McpActionApprovalClient';
import { McpReviewLoading } from '@/features/mcp/components/McpReviewFrame';

export const dynamic = 'force-dynamic';

export default async function McpActionApprovalPage({
  params,
}: {
  params: Promise<{ approvalId: string }>;
}) {
  const { approvalId } = await params;

  return (
    <Suspense fallback={<McpReviewLoading kind="action" />}>
      <McpActionApprovalClient approvalId={approvalId} />
    </Suspense>
  );
}
