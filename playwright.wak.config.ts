import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  testMatch: /(?:fix-queue-p2-p3|e2e-full-audit|planner-contacts-wak19-wak05|login-wak38|overview-report-wak14-wak24|expense-save-wak23|mcp-permissions-wak-perm-001|admin-web17-web21|admin|stop-draft-guard-wak36)\.spec\.ts$/,
  workers: 1,
  timeout: 420_000,
  expect: { timeout: 45_000 },
  reporter: 'list',
  outputDir: './test-results/wak-qa',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: 'http://localhost:3220',
    serviceWorkers: 'block',
    launchOptions: {
      args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1'],
    },
  },
  webServer: [
    { command: 'node tests/appearance-mock-upstream.mjs', port: 3120, env: { WAKERU_MOCK_PORT: '3120' }, reuseExistingServer: false },
    {
      command: 'node node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port 3220',
      port: 3220,
      timeout: 420_000,
      reuseExistingServer: false,
      env: {
        WAKERU_API_BASE_URL: 'http://127.0.0.1:3120/api/v1',
        NEXT_PUBLIC_API_BASE_URL: '/api/v1',
        NEXT_PUBLIC_FIREBASE_API_KEY: 'mock-key',
        NEXT_PUBLIC_FIREBASE_PROJECT_ID: 'mock-project',
        NEXT_PUBLIC_FIREBASE_APP_ID: 'mock-app',
        NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: 'mock.example.test',
        WAKERU_TEST_DIST_DIR: '.next/wak-qa',
        NEXT_TELEMETRY_DISABLED: '1',
      },
    },
  ],
});
