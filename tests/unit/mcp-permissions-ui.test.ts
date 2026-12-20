import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('WAK-MCP-PERM-001: MCP Access settings route & navigation links exist', () => {
  const pageFile = path.resolve(
    process.cwd(),
    'src/app/(traveler)/settings/integrations/mcp/page.tsx',
  );
  const clientFile = path.resolve(
    process.cwd(),
    'src/app/(traveler)/settings/integrations/mcp/McpAccessClient.tsx',
  );
  const apiFile = path.resolve(process.cwd(), 'src/api/mcpPermissions.ts');
  const sidebarFile = path.resolve(
    process.cwd(),
    'src/design-system/components/travelerNavigation.ts',
  );
  const profileFile = path.resolve(
    process.cwd(),
    'src/app/(traveler)/profile/ProfileClient.tsx',
  );

  assert.equal(fs.existsSync(pageFile), true, 'page.tsx missing');
  assert.equal(fs.existsSync(clientFile), true, 'McpAccessClient.tsx missing');
  assert.equal(fs.existsSync(apiFile), true, 'mcpPermissions.ts API client missing');

  const clientSrc = fs.readFileSync(clientFile, 'utf-8');
  assert.match(clientSrc, /Confirm Expanded AI Access/);
  assert.match(clientSrc, /Disconnect Client/);
  assert.match(clientSrc, /Only selected trips/);
  assert.match(clientSrc, /Always Allow/);
  assert.match(clientSrc, /Ask First/);
  assert.match(clientSrc, /SegmentedTabs/);
  assert.match(clientSrc, /Permissions & Clients/);
  assert.match(clientSrc, /Audit History/);
  assert.match(clientSrc, /enabled:\s*activeTab\s*===\s*'audit'/);
  assert.match(clientSrc, /add_expense/);
  assert.match(clientSrc, /GlassCard/);
  assert.match(clientSrc, /formatGrantTag/);
  assert.match(clientSrc, /getOutcomeBadgeVariant/);
  assert.match(clientSrc, /Delete Entry/);
  assert.match(clientSrc, /Clear History/);

  const hooksFile = path.resolve(process.cwd(), 'src/hooks/useMcpPermissions.ts');
  const hooksSrc = fs.readFileSync(hooksFile, 'utf-8');
  assert.match(hooksSrc, /enabled\?:\s*boolean/);
  assert.match(hooksSrc, /staleTime:\s*30_000/);
  assert.match(hooksSrc, /refetchOnWindowFocus:\s*false/);
  assert.match(hooksSrc, /keepPreviousData/);
  assert.match(hooksSrc, /useDeleteMcpAuditLog/);
  assert.match(hooksSrc, /useClearMcpAuditLogs/);

  const apiSrc = fs.readFileSync(apiFile, 'utf-8');
  assert.match(apiSrc, /'add_expense'/);
  assert.match(apiSrc, /deleteAuditLog/);
  assert.match(apiSrc, /clearAuditLogs/);

  const queryKeysSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/hooks/queryKeys.ts'),
    'utf-8',
  );
  assert.match(queryKeysSrc, /scoped\('mcp',\s*'connections'\)/);

  const approvalClientSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/app/mcp/approvals/[approvalId]/McpActionApprovalClient.tsx'),
    'utf-8',
  );
  assert.match(approvalClientSrc, /add_expense:/);
  assert.match(approvalClientSrc, /Shared Expense Breakdown/);

  const sidebarSrc = fs.readFileSync(sidebarFile, 'utf-8');
  assert.match(sidebarSrc, /\/settings\/integrations\/mcp/);

  const profileSrc = fs.readFileSync(profileFile, 'utf-8');
  assert.match(profileSrc, /\/settings\/integrations\/mcp/);
});
