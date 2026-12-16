import React, { Suspense } from 'react';
import { McpActionApprovalClient } from './McpActionApprovalClient';

export const dynamic = 'force-dynamic';

export default async function McpActionApprovalPage({
  params,
}: {
  params: Promise<{ approvalId: string }>;
}) {
  const { approvalId } = await params;

  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-xl px-4 py-12 text-sm text-center">
          Loading Wakeru MCP action approval...
        </div>
      }
    >
      <McpActionApprovalClient approvalId={approvalId} />
    </Suspense>
  );
}
