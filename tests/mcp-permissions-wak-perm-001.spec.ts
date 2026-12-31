import { test, expect } from '@playwright/test';
import type { McpConnectionItem } from '../src/api/mcpPermissions';

const TEST_USER = {
  _id: 'usr_manish',
  id: 'usr_manish',
  name: 'Manish',
  displayName: 'Manish',
  email: 'manish@wakeru.test',
  role: 'user',
  activeMode: 'customer',
  preferences: {
    theme: 'light',
    defaultCurrency: 'INR',
    language: 'en',
    timezone: 'Asia/Kolkata',
  },
};

const OPERATION_DESCRIPTORS = [
  {
    operation: 'read_trips',
    label: 'Read authorized trips & itinerary',
    description: 'View trip metadata, members, stops, and day-by-day plans.',
    defaultMode: 'always_allow',
    allowedModes: ['always_allow', 'deny'],
    riskLevel: 'low',
  },
  {
    operation: 'add_itinerary',
    label: 'Add / update itinerary activities',
    description: 'Append activities and itinerary days via single or bulk itinerary tools.',
    defaultMode: 'ask_first',
    allowedModes: ['always_allow', 'ask_first', 'deny'],
    riskLevel: 'low',
  },
  {
    operation: 'add_stop',
    label: 'Add / update destination stops',
    description: 'Append destination stops and FX metadata to authorized trips.',
    defaultMode: 'ask_first',
    allowedModes: ['always_allow', 'ask_first', 'deny'],
    riskLevel: 'low',
  },
  {
    operation: 'create_trip',
    label: 'Create trip',
    description: 'Create new trips with optional initial stops and itinerary items.',
    defaultMode: 'ask_first',
    allowedModes: ['always_allow', 'ask_first', 'deny'],
    riskLevel: 'medium',
  },
  {
    operation: 'invite_members',
    label: 'Invite members',
    description: 'Send trip invitations to collaborators.',
    defaultMode: 'ask_first',
    allowedModes: ['ask_first', 'deny'],
    riskLevel: 'high',
  },
  {
    operation: 'manage_expenses',
    label: 'Manage expenses',
    description: 'Create or modify shared expenses (requires confirmation).',
    defaultMode: 'ask_first',
    allowedModes: ['ask_first', 'deny'],
    riskLevel: 'high',
  },
  {
    operation: 'delete_trip',
    label: 'Delete / destructive changes',
    description: 'Archive, permanently delete, or change trip ownership/roles.',
    defaultMode: 'ask_first',
    allowedModes: ['ask_first', 'deny'],
    riskLevel: 'high',
  },
  {
    operation: 'settlement_confirm',
    label: 'Payments & settlement confirmation',
    description: 'Initiate, confirm, or revert settlement payments.',
    defaultMode: 'ask_first',
    allowedModes: ['ask_first', 'deny'],
    riskLevel: 'high',
  },
];

const syntheticConsent = { essential: true, hasRecordedDecision: true, source: 'settings', location: false, camera: false, contacts: false, marketing: false, analytics: false };
test.describe('WAK-MCP-PERM-001: Settings -> AI & MCP Access UI', () => {
  test('renders connected AI clients, safety floor, grant-expansion confirmation modal, revoke flow & mobile layout', async ({
    context,
    page,
    baseURL,
  }) => {
    await context.addCookies([
      {
        name: 'wakeru_access_token',
        value: 'qa_demo_token',
        url: baseURL ?? 'http://localhost:3000',
      },
    ]);
    await context.addInitScript(() => {
      localStorage.setItem(
        'wakeru_consent_preferences_v1',
        JSON.stringify({
          hasRecordedDecision: true,
          source: 'banner',
          updatedAt: new Date().toISOString(),
          location: false,
          camera: false,
          contacts: false,
          marketing: false,
          analytics: false,
        }),
      );
    });

    let connectionState: McpConnectionItem = {
      grantId: 'mcpg_claude_1',
      clientId: 'cli_claude_1',
      clientName: 'Claude Desktop',
      status: 'active',
      scopes: ['trips:read', 'trips:write', 'trips:invite'],
      resource: 'http://localhost:3000/mcp',
      lastUsedAt: new Date().toISOString(),
      grantExpiresAt: new Date(Date.now() + 30 * 86400_000).toISOString(),
      revokedAt: null,
      createdAt: new Date().toISOString(),
      policy: {
        preset: 'ask_first',
        tripScopeMode: 'all',
        selectedTripIds: [],
        rules: {
          read_trips: 'always_allow',
          add_itinerary: 'ask_first',
          add_stop: 'ask_first',
          add_expense: 'ask_first',
          create_trip: 'ask_first',
          update_trip: 'ask_first',
          update_stop: 'ask_first',
          manage_trip_bookings: 'ask_first',
          link_booking_to_trip: 'ask_first',
          update_itinerary_activity: 'ask_first',
          invite_members: 'ask_first',
          manage_expenses: 'ask_first',
          delete_trip: 'ask_first',
          settlement_confirm: 'ask_first',
        },
        policyVersion: 1,
        expiresAt: new Date(Date.now() + 30 * 86400_000).toISOString(),
        expiryOption: '30d',
      },
    };

    const updates: Array<{ confirmExpansion: boolean; selectedTripIds: string[] }> = [];
    let revokeCalled = false;
    let auditLogsState = [
      {
        id: 'aud_1',
        clientId: 'cli_claude_1',
        clientName: 'Claude Desktop',
        grantId: 'mcpg_claude_1',
        operation: 'add_stop',
        action: 'add_stops',
        tripId: 'trip_goa_1',
        targetId: null,
        decision: 'executed',
        outcome: 'success',
        correlationId: 'mcp_test_corr_1',
        metadata: { mode: 'always_allow' },
        createdAt: new Date().toISOString(),
      },
    ];

    auditLogsState = [
      ...auditLogsState,
      { ...auditLogsState[0], id: 'aud_2', correlationId: 'mcp_test_corr_2', decision: 'allowed_by_grant' },
      { ...auditLogsState[0], id: 'aud_3', correlationId: 'mcp_test_corr_2', decision: 'failed',
        outcome: 'blocked', metadata: { ...auditLogsState[0].metadata, code: 'PLAN_LIMIT_EXCEEDED', message: 'sensitive fixture' } },
    ] as typeof auditLogsState;

    await page.route('**/api/**', async (route) => {
      const url = route.request().url();
      const method = route.request().method();
      if (url.endsWith('/users/consent')) return route.fulfill({ json: { success: true, data: { consent: syntheticConsent } } });

      if (url.includes('/api/v1/auth/me')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            data: { user: TEST_USER, vendor: null, hasVendorAccount: false, regionCode: 'IN' },
          }),
        });
      }

      if (url.includes('/api/v1/mcp/connections/mcpg_claude_1/permissions/preview')) {
        const body = route.request().postDataJSON();
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            data: {
              grantId: 'mcpg_claude_1',
              clientName: 'Claude Desktop',
              currentPreset: connectionState.policy.preset,
              proposedPreset: body.preset,
              currentTripScopeMode: connectionState.policy.tripScopeMode,
              proposedTripScopeMode: body.tripScopeMode,
              addedAlwaysAllow: body.preset === 'planner' ? ['add_itinerary', 'add_stop'] : [],
              narrowedOperations: [],
              widenedTripScope: false,
              extendedExpiry: false,
              requiresConfirmation: body.preset === 'planner',
              effectiveRules: {
                ...connectionState.policy.rules,
                add_itinerary: 'always_allow',
                add_stop: 'always_allow',
              },
              selectedTripIds: body.selectedTripIds || [],
              proposedExpiresAt: new Date(Date.now() + 30 * 86400_000).toISOString(),
            },
          }),
        });
      }

      if (url.includes('/api/v1/mcp/connections/mcpg_claude_1/permissions') && method === 'PUT') {
        const body = route.request().postDataJSON();
        updates.push(body);
        connectionState = {
          ...connectionState,
          policy: {
            ...connectionState.policy,
            preset: body.preset,
            tripScopeMode: body.tripScopeMode,
            selectedTripIds: body.selectedTripIds || [],
            rules: {
              ...connectionState.policy.rules,
              add_itinerary: 'always_allow',
              add_stop: 'always_allow',
            },
            policyVersion: 2,
          },
        };
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ success: true, data: connectionState.policy }),
        });
      }

      if (url.includes('/api/v1/mcp/connections/mcpg_claude_1/revoke') && method === 'POST') {
        revokeCalled = true;
        connectionState = { ...connectionState, status: 'revoked', revokedAt: new Date().toISOString() };
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ success: true, message: 'MCP connection revoked' }),
        });
      }

      if (url.endsWith('/api/v1/mcp/connections/mcpg_claude_1/nickname') && method === 'PATCH') {
        const { nickname } = route.request().postDataJSON();
        connectionState = { ...connectionState, nickname };
        return route.fulfill({ json: { success: true, data: { nickname } } });
      }
      if (url.includes('/api/v1/mcp/connections')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            data: {
              connections: [connectionState],
              availableTrips: [
                { id: 'trip_goa_1', title: 'Goa Weekend', status: 'active', baseCurrency: 'INR', myRole: 'owner' },
                { id: 'trip_bali_2', title: 'Bali Retreat', status: 'planning', baseCurrency: 'INR', myRole: 'owner' },
              ],
              operationDescriptors: OPERATION_DESCRIPTORS,
            },
          }),
        });
      }

      if (url.includes('/api/v1/mcp/audit-logs/aud_1') && route.request().method() === 'DELETE') {
        auditLogsState = auditLogsState.filter((item) => item.id !== 'aud_1');
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ success: true, data: { deleted: true } }),
        });
      }

      if (url.includes('/api/v1/mcp/audit-logs') && route.request().method() === 'DELETE') {
        auditLogsState = [];
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ success: true, data: { deletedCount: 1 } }),
        });
      }

      if (url.includes('/api/v1/mcp/audit-logs')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            data: {
              logs: auditLogsState,
              totalCount: auditLogsState.length,
              page: 1,
              limit: 15,
            },
          }),
        });
      }

      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: {} }),
      });
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/settings/integrations/mcp');

    await expect(page.getByRole('main').getByRole('heading', { name: 'Manage AI & MCP access' })).toBeVisible();
    await expect(page.getByText('Claude Desktop').first()).toBeVisible();
    await expect(page.getByText('Could not load your account privacy choices.')).toHaveCount(0);
    await page.screenshot({ path: 'test-results/mcp-ui-preview/settings-desktop.png', fullPage: false });
    await page.getByText('Connection nickname', { exact: true }).first().click();
    const nickname = page.getByRole('textbox', { name: 'Connection nickname' });
    await nickname.fill('Travel laptop');
    await page.getByRole('button', { name: 'Save nickname' }).click();
    await expect(page.getByRole('heading', { name: 'Travel laptop · Claude Desktop' })).toBeVisible();
    await nickname.clear();
    await page.getByRole('button', { name: 'Save nickname' }).click();
    await expect(page.getByRole('heading', { name: 'Claude Desktop', exact: true })).toBeVisible();
    for (const width of [320, 360, 390, 430, 768, 1024, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(page.getByRole('button', { name: 'Save Permissions' })).toBeVisible();
      await expect.poll(() => page.evaluate(() =>
        document.documentElement.scrollWidth - window.innerWidth
      ), { message: `MCP page overflow at ${width}px` }).toBeLessThanOrEqual(2);
    }
    await page.setViewportSize({ width: 1280, height: 800 });

    // High-risk Invite members must have Always Allow disabled
    await page.getByText(/Individual operation rules/).click();
    const inviteGroup = page.getByRole('group', { name: 'Invite members permission' });
    await expect(inviteGroup.getByRole('button', { name: 'Always Allow' })).toBeDisabled();

    // Switch to Planner Mode and restrict to selected trip
    await page.getByRole('button', { name: /Planner Mode/i }).click();
    await page.getByRole('button', { name: /Only selected trips/i }).click();
    await page.getByText('Goa Weekend').click();

    await page.getByRole('button', { name: 'Save Permissions' }).click();

    // Confirmation modal opens because Always Allow was added
    await expect(page.getByText('Confirm Expanded AI Access')).toBeVisible();
    await page.getByRole('button', { name: 'Confirm Expanded Access' }).click();

    await expect.poll(() => updates.at(-1)?.confirmExpansion).toBe(true);
    expect(updates.at(-1)?.selectedTripIds).toEqual(['trip_goa_1']);

    // Mobile viewport overflow check + audit log visibility on clean mobile load
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/settings/integrations/mcp');
    await expect(page.getByRole('main').getByRole('heading', { name: 'Manage AI & MCP access' })).toBeVisible();
    const overflowInfo = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflowInfo.scrollWidth).toBeLessThanOrEqual(overflowInfo.innerWidth + 2);
    await page.screenshot({ path: 'test-results/mcp-ui-preview/settings-mobile.png', fullPage: false });
    await page.getByRole('tab', { name: /Audit History/i }).click();
    await expect(page.getByText('mcp_test_corr_1').filter({visible:true}).first()).toBeVisible();
    await expect(page.getByText('Permission check only').filter({visible:true}).first()).toBeVisible();
    await expect(page.getByText('Plan limit reached. No changes saved.').filter({visible:true}).first()).toBeVisible();
    await expect(page.getByText('sensitive fixture')).toHaveCount(0);
    await page.getByRole('button', { name: 'Delete audit log add_stops' }).filter({visible:true}).first().click();
    await page.getByRole('button', { name: 'Delete Entry' }).click();
    await expect(page.getByText('mcp_test_corr_1')).toHaveCount(0);

    // Switch back to Permissions tab & revoke client via confirmation dialog
    await page.getByRole('tab', { name: /Permissions & Clients/i }).click();
    await page.getByRole('button', { name: 'Disconnect Client' }).click();
    await page.getByRole('button', { name: 'Disconnect Client' }).last().click();
    await expect.poll(() => revokeCalled).toBe(true);
  });

  test('MCP-10: connections require explicit OAuth consent', async ({ context, page, baseURL }) => {
    await context.addCookies([{ name: 'wakeru_access_token', value: 'qa_demo_token', url: baseURL! }]);
    const scopes = ['trips:read', 'connections:read', 'limits:read', 'status:read', 'budget:read', 'bookings:read', 'expenses:read'];
    const decisions: string[][] = [];
    await page.route('**/api/v1/**', async route => {
      const req = route.request();
      const path = new URL(req.url()).pathname;
      let data: unknown = {};
      if (path.endsWith('/users/consent')) data = { consent: syntheticConsent };
      if (path.endsWith('/auth/me')) data = { user: TEST_USER, vendor: null, hasVendorAccount: false, regionCode: 'IN' };
      if (path.endsWith('/oauth/grants')) data = { grants: [] };
      if (path.endsWith('/oauth/context')) data = {
        clientName: 'Fixture planner', clientId: 'fixture', redirectUri: baseURL + '/callback',
        resource: baseURL + '/mcp', allowedScopes: scopes, requestedScopes: scopes,
        writesEnabled: true, invitesEnabled: true,
      };
      if (path.endsWith('/oauth/decision')) {
        expect(req.method()).toBe('POST');
        decisions.push(req.postDataJSON().approvedScopes);
        data = { redirectUrl: baseURL + '/callback' };
      }
      await route.fulfill({ json: { success: true, data } });
    });
    await page.route('**/callback', route => route.fulfill({ body: 'Fixture complete' }));
    await page.goto('/oauth/authorize?client_id=fixture&code_challenge=fixture&scope=trips:read%20connections:read');
    await page.setViewportSize({ width: 1440, height: 900 });
    const permission = page.locator('input[value="connections:read"]');
    await expect(permission).not.toBeChecked();
    await page.screenshot({ path: 'test-results/mcp-ui-preview/consent-desktop.png', fullPage: false });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(2);
    await page.screenshot({ path: 'test-results/mcp-ui-preview/consent-mobile.png', fullPage: false });
    const limits = page.locator('input[value="limits:read"]');
    await expect(limits).not.toBeChecked();
    await permission.check();
    await limits.check();
    const status = page.locator('input[value="status:read"]');
    await expect(status).not.toBeChecked();
    await status.check();
    const budget = page.locator('input[value="budget:read"]');
    await expect(budget).not.toBeChecked();
    await budget.check();
    const bookings = page.locator('input[value="bookings:read"]');
    await expect(bookings).not.toBeChecked();
    await bookings.check();
    const expenses = page.locator('input[value="expenses:read"]');
    await expect(expenses).not.toBeChecked();
    await expenses.check();
    await page.getByRole('button', { name: 'Approve access' }).click();
    await expect(page).toHaveURL(baseURL + '/callback');
    expect(decisions).toEqual([scopes]);
  });

  for (const [action, field, before, after] of [
    ['update_trip', 'title', 'Goa', 'Coastal walk'],
    ['update_stop', 'currentExchangeRate', '1', '84.25'],
    ['update_itinerary_activity', 'time', '10:00', '11:30'],
    ['add_trip_booking', 'flight 1', 'New entry', 'QA123'],
    ['bulk_add_trip_bookings', 'stay 2', 'New entry', 'QA Hotel'],
    ['update_trip_booking', 'transport bus1', '08:00', '09:00'],
    ['link_booking_to_trip', 'stay booking1', 'Unlinked', 'day2'],
    ['move_itinerary_activity', 'Museum', 'day1', 'day2'],
    ['reorder_stops', 'Stop order', 'Park → Pier', 'Pier → Park'],
  ]) test('MCPF-04 / MCPF-17 shows exact changes for ' + action, async ({ page, context, baseURL }) => {
    await context.addCookies([{ name: 'wakeru_access_token', value: 'qa_demo_token', url: baseURL! }]);
    await page.route('**/api/v1/**', async route => {
      const path = new URL(route.request().url()).pathname;
      const data = path.endsWith('/auth/me') ? { user: TEST_USER } : path.endsWith('/approvals/apr_edit') ? {
        id: 'apr_edit', action, targetTripId: 'trip_goa', clientId:'fixture-client', clientName: 'Fixture',
        status: 'pending', expired: false, expiresAt: new Date(Date.now() + 600000).toISOString(),
        preview: { tripId: 'trip_goa', expectedVersion: 5, stopId: 'stop1', baseCurrency: 'INR',
          dayId: 'day1', activityId: 'activity1', changes: [{ field, before, after }] },
      } : {};
      await route.fulfill({ json: { success: true, data } });
    });
    await page.goto('/mcp/approvals/apr_edit');
    await expect(page.getByText('Trip trip_goa · Version 5')).toBeVisible();
    await expect(page.getByText('Before · ' + before)).toBeVisible();
    await expect(page.getByText('After · ' + after)).toBeVisible();
  });

  for (const decision of ['approve', 'deny'] as const) {
  test(`MCP-03 / MCP-10: exact preview, ${decision}, and terminal state after reload`, async ({
    context,
    page,
    baseURL,
  }) => {
    const decisions: string[] = [];
    const terminal = decision === 'approve' ? 'approved' : 'denied';
    await context.addCookies([
      {
        name: 'wakeru_access_token',
        value: 'qa_demo_token',
        url: baseURL ?? 'http://localhost:3000',
      },
    ]);
    await context.addInitScript(() => {
      localStorage.setItem(
        'wakeru_consent_preferences_v1',
        JSON.stringify({
          hasRecordedDecision: true,
          source: 'banner',
          updatedAt: new Date().toISOString(),
          location: false,
          camera: false,
          contacts: false,
          marketing: false,
          analytics: false,
        }),
      );
    });

    await page.route('**/api/v1/**', async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      const pathname = url.pathname;
      const fulfillJson = (status: number, body: unknown) =>
        route.fulfill({
          status,
          contentType: 'application/json',
          body: JSON.stringify(body),
        });

      if (pathname.endsWith('/auth/me')) {
        return fulfillJson(200, { success: true, data: { user: TEST_USER, vendor: null, hasVendorAccount: false, regionCode: 'IN' } });
      }
      if (pathname.endsWith('/users/consent')) return fulfillJson(200, { success: true, data: { consent: syntheticConsent } });
      if (pathname.endsWith('/notifications/unread-count')) {
        return fulfillJson(200, { success: true, data: { unreadCount: 0 } });
      }
      if (pathname.endsWith('/mcp/approvals/apr_mcp03_test')) {
        return fulfillJson(200, {
          success: true,
          data: {
            id: 'apr_mcp03_test',
            action: 'create_trip',
            targetTripId: null,
            clientId: 'cli_claude_1',
            clientName: 'Claude Desktop',
            status: decisions.length ? terminal : 'pending',
            expired: false,
            expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
            preview: {
              action: 'create_trip',
              trip: {
                title: 'Bali Audit Trip',
                description: 'Coastal itinerary check',
                startDate: '2026-08-01T00:00:00.000Z',
                endDate: '2026-08-05T00:00:00.000Z',
                baseCurrency: 'INR',
                totalBudget: 75000,
                defaultSplitMethod: 'equal',
              },
              stops: [
                {
                  order: 0,
                  name: 'Ubud',
                  emoji: '🌴',
                  country: 'ID',
                  countryName: 'Indonesia',
                  currency: 'IDR',
                  currentExchangeRate: 192.5,
                  budget: 500000,
                  startDate: '2026-08-01T00:00:00.000Z',
                  endDate: '2026-08-03T00:00:00.000Z',
                  location: { lat: -8.5069, lng: 115.2625, formattedAddress: 'Gianyar, Bali' },
                  notes: 'Check rice terrace timings',
                },
              ],
              activities: [
                {
                  dayNumber: 1,
                  date: '2026-08-01T00:00:00.000Z',
                  activity: 'Tegallalang Sunrise Walk',
                  category: 'sightseeing',
                  time: '06:30',
                  location: 'Tegallalang',
                  notes: 'Bring cash for entry',
                },
              ],
            },
          },
        });
      }
      if (pathname.endsWith('/mcp/approvals/apr_mcp03_test/decision')) {
        expect(req.method()).toBe('POST');
        expect(req.postDataJSON()).toEqual({ decision });
        decisions.push(req.postDataJSON().decision);
        return fulfillJson(200, {
          success: true,
          data: { id: 'apr_mcp03_test', status: terminal },
        });
      }
      return fulfillJson(200, { success: true, data: {} });
    });

    await page.goto('/mcp/approvals/apr_mcp03_test');
    await expect(page.getByRole('heading', { name: 'Approve Trip Creation' })).toBeVisible();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.screenshot({ path: 'test-results/mcp-ui-preview/approval-desktop-' + decision + '.png', fullPage: false });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(2);
    await page.screenshot({ path: 'test-results/mcp-ui-preview/approval-mobile-' + decision + '.png', fullPage: false });
    await expect(page.getByText('Bali Audit Trip').first()).toBeVisible();
    await expect(page.getByText(/FX 192\.5/).first()).toBeVisible();
    await expect(page.getByText(/Budget 500000/).first()).toBeVisible();
    await expect(page.getByText('Location: Gianyar, Bali')).toBeVisible();
    await expect(page.getByText('Notes: Check rice terrace timings')).toBeVisible();
    await expect(page.getByText('Tegallalang Sunrise Walk').first()).toBeVisible();
    await expect(page.getByText('Notes: Bring cash for entry')).toBeVisible();
    const approve = page.getByRole('button', { name: 'Approve action' });
    const deny = page.getByRole('button', { name: 'Deny', exact: true });
    await expect(approve).toBeVisible();
    await expect(deny).toBeVisible();
    expect(decisions).toEqual([]);
    await (decision === 'approve' ? approve : deny).click();
    await expect.poll(() => decisions).toEqual([decision]);
    await expect(approve).toHaveCount(0);
    await expect(deny).toHaveCount(0);
    await page.reload();
    await expect(page.getByText('Bali Audit Trip').first()).toBeVisible();
    await expect(approve).toHaveCount(0);
    await expect(deny).toHaveCount(0);
    expect(decisions).toEqual([decision]);
  });
  }
});

const MCP_LOCAL='http://localhost:3220',MCP_APPROVAL='fixture-approval-review',MCP_ROUTE='/mcp/approvals/'+MCP_APPROVAL;
async function approvalFixture(context:import('@playwright/test').BrowserContext){
  const user=(account:'A'|'B')=>({_id:'fixture-mcp-'+account,id:'fixture-mcp-'+account,displayName:'Fixture Account '+account,name:'Fixture Account '+account,email:'fixture-'+account+'@example.test',role:'user',activeMode:'customer',preferences:{theme:'light',defaultCurrency:'INR',language:'en',timezone:'UTC'}});
  const expiresAt=new Date(Date.now()+15*60_000).toISOString();
  const state={status:'pending',mode:'normal' as 'normal'|'forbidden'|'wrong-id'|'malformed-decision',account:'A' as 'A'|'B',holdA:false,held:0,posts:[] as unknown[],unexpectedWrites:[] as string[],reads:0};
  let release=()=>{};
  const approval=()=>({id:state.mode==='wrong-id'?'other-fixture-approval':MCP_APPROVAL,action:'add_itinerary_activity',targetTripId:'fixture-trip',clientId:'fixture-ai',clientName:'Fixture AI',status:state.status,expired:false,expiresAt,preview:{dayNumber:2,date:'2026-12-29',activity:{activity:'Fixture private A itinerary',category:'sightseeing',time:'11:20',location:'Fixture place',notes:'Fixture authorized note'}}});
  await context.addCookies([{name:'wakeru_access_token',value:'qa_mcp_fixture_A',url:MCP_LOCAL}]);
  await context.addInitScript(()=>localStorage.setItem('wakeru_consent_preferences_v1',JSON.stringify({hasRecordedDecision:true,source:'banner',updatedAt:new Date().toISOString(),location:false,camera:false,contacts:false,marketing:false,analytics:false})));
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname,method=req.method();
    if(url.origin!==MCP_LOCAL)return route.abort();
    if(!path.startsWith('/api/'))return route.continue();
    const ok=(data:unknown)=>route.fulfill({json:{success:true,data}});
    if(path.includes('/auth/me'))return ok({user:user(state.account),vendor:null,hasVendorAccount:false,regionCode:'IN'});
    if(path.endsWith('/users/consent'))return ok({consent:syntheticConsent});
    if(path.includes('/readiness'))return route.fulfill({json:{status:'ready'}});
    if(path==='/api/v1'+MCP_ROUTE&&method==='GET'){
      state.reads++;const account=state.account,value=approval();
      if(account==='A'&&state.holdA){state.held++;await new Promise<void>(resolve=>{release=resolve;});}
      if(account==='B'||state.mode==='forbidden')return route.fulfill({status:403,json:{success:false,message:'Synthetic scope denied'}});
      return ok(value);
    }
    if(path==='/api/v1'+MCP_ROUTE+'/decision'&&method==='POST'){
      const body=req.postDataJSON();state.posts.push(body);
      if(state.mode==='malformed-decision')return ok({id:'wrong-fixture',status:'approved'});
      state.status=body.decision==='approve'?'approved':'denied';return ok({id:MCP_APPROVAL,status:state.status});
    }
    if(method!=='GET'){state.unexpectedWrites.push(method+' '+path);return route.fulfill({status:405,json:{success:false,message:'Synthetic fixture only'}});}
    if(path.includes('/notifications/unread-count'))return ok({unreadCount:0});
    return ok({});
  });
  return {state,release:()=>{state.holdA=false;release();}};
}

test('WAK-MCP-02/04 exact scoped approval, executing and partial status read-only, stale preview hidden on denial/account switch',async({page,context,baseURL})=>{
  test.skip(baseURL!==MCP_LOCAL,'Synthetic loopback only');
  const {state,release}=await approvalFixture(context);
  try{
    await page.goto(MCP_ROUTE);
    await expect(page.getByText('Could not load your account privacy choices.')).toHaveCount(0);
    const preview=page.getByText('Fixture private A itinerary',{exact:true});
    const approve=page.getByRole('button',{name:'Approve action'});
    const refresh=page.getByRole('button',{name:'Refresh approval status'});
    await expect(preview).toBeVisible();
    await expect(approve).toBeEnabled();
    // User saw pending, but the server now reports executing. Preflight must prevent the POST.
    state.status='executing';await approve.click();
    await expect(page.getByText(/Execution is in progress or awaiting status confirmation/)).toBeVisible();
    await expect(approve).toHaveCount(0);expect(state.posts).toEqual([]);
    state.status='partial_failed';await refresh.click();
    await expect(page.getByText(/Saved and failed steps are not verified here/)).toBeVisible();
    await expect(page.getByRole('button',{name:/retry|resume|resend/i})).toHaveCount(0);
    state.mode='forbidden';await refresh.click();
    await expect(page.getByText(/Could not verify this approval for the current account/)).toBeVisible();
    await expect(preview).toHaveCount(0);await expect(approve).toHaveCount(0);
    const beforeWrongId=state.reads;state.mode='wrong-id';await refresh.click();
    await expect.poll(()=>state.reads).toBeGreaterThan(beforeWrongId);
    await expect(refresh).toBeEnabled();
    await expect(page.getByText(/Could not verify this approval for the current account/)).toBeVisible();
    await expect(preview).toHaveCount(0);
    state.mode='normal';state.status='pending';await refresh.click();
    await expect(approve).toBeVisible();
    state.holdA=true;await refresh.click();
    await expect.poll(()=>state.held).toBe(1);
    await expect(preview).toHaveCount(0);
    state.account='B';await context.addCookies([{name:'wakeru_access_token',value:'qa_mcp_fixture_B',url:MCP_LOCAL}]);
    await page.reload();await expect(page.getByText(/Could not verify this approval for the current account/)).toBeVisible();
    release();await expect(preview).toHaveCount(0);await expect(approve).toHaveCount(0);
    expect(state.posts).toEqual([]);expect(state.unexpectedWrites).toEqual([]);
  }finally{release();}
});

test('WAK-MCP-02 uncertain decision never reports success or enables repeat, exact later approval readback',async({page,context,baseURL})=>{
  test.skip(baseURL!==MCP_LOCAL,'Synthetic loopback only');
  const {state}=await approvalFixture(context);
  await page.goto(MCP_ROUTE);
  await expect(page.getByText('Could not load your account privacy choices.')).toHaveCount(0);
  const approve=page.getByRole('button',{name:'Approve action'}),refresh=page.getByRole('button',{name:'Refresh approval status'});
  await expect(approve).toBeEnabled();
  state.mode='malformed-decision';await approve.click();
  await expect.poll(()=>state.posts.length).toBe(1);
  await expect(page.getByText(/Decision outcome not confirmed/)).toBeVisible();
  await expect(page.getByText('Action Approved',{exact:true})).toHaveCount(0);
  await expect(approve).toHaveCount(0);await expect(page.getByRole('button',{name:'Deny',exact:true})).toHaveCount(0);
  await expect(page.getByText(/Decision already attempted/)).toBeVisible();
  await page.locator('form').evaluate(form=>form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));
  await refresh.click();await expect(page.getByText(/Decision already attempted/)).toBeVisible();
  expect(state.posts).toEqual([{decision:'approve'}]);
  // Subsequent authoritative status confirms approval, not execution.
  state.status='approved';state.mode='normal';await refresh.click();
  await expect(page.getByText(/approval is not proof of execution/)).toBeVisible();
  await expect(approve).toHaveCount(0);
  expect(state.posts).toHaveLength(1);expect(state.unexpectedWrites).toEqual([]);
});
