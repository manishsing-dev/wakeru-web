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
    'src/design-system/components/AppSidebar.tsx',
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

  const sidebarSrc = fs.readFileSync(sidebarFile, 'utf-8');
  assert.match(sidebarSrc, /\/settings\/integrations\/mcp/);

  const profileSrc = fs.readFileSync(profileFile, 'utf-8');
  assert.match(profileSrc, /\/settings\/integrations\/mcp/);
});
