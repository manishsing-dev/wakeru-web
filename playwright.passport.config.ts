import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';

// Run: npx playwright test --config playwright.passport.config.ts
// Optional: PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/local/chromium (no repository dependency changes).
// Both servers bind to loopback and the spec rejects all external browser requests.
const baseURL = 'http://127.0.0.1:3156';
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
export default defineConfig({
  testDir: './tests',
  testMatch: 'travel-passport.spec.ts',
  timeout: 180_000,
  expect: { timeout: 40_000 },
  workers: 1,
  reporter: 'list',
  outputDir: './test-results/passport-qa',
  use: {
    ...devices['Desktop Chrome'],
    baseURL,
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
    launchOptions: executablePath ? { executablePath, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] } : {},
  },
  webServer: [
    {
      command: 'node tests/appearance-mock-upstream.mjs',
      port: 3157,
      reuseExistingServer: false,
      env: { WAKERU_MOCK_PORT: '3157' },
    },
    {
      command: 'npm run dev -- --webpack --hostname 127.0.0.1 --port 3156',
      url: baseURL,
      timeout: 420_000,
      reuseExistingServer: false,
      env: {
        WAKERU_QA_MODE: 'true',
        QA_SITE_ORIGIN: baseURL,
        QA_API_ORIGIN: 'http://127.0.0.1:3157',
        WAKERU_API_BASE_URL: 'http://127.0.0.1:3157/api/v1',
        NEXT_PUBLIC_API_BASE_URL: '/api/v1',
        WAKERU_TEST_DIST_DIR: '.next/appearance-test',
        NEXT_TELEMETRY_DISABLED: '1',
        NEXT_FONT_GOOGLE_MOCKED_RESPONSES: path.resolve('tests/mcp-fonts.cjs'),
        WAKERU_BFF_SECRET: 'qa-passport-LOCAL-FIXTURE-only-not-a-real-secret',
        AUTH_SECRET: 'qa-passport-LOCAL-FIXTURE-only-not-real-auth-secret',
      },
    },
  ],
});
