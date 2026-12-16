import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: './tests', testMatch: 'seasonal-themes.spec.ts', timeout: 180_000,
  workers: 1, reporter: 'list', outputDir: './test-results/appearance-qa',
  use: { ...devices['Desktop Chrome'], baseURL: 'http://localhost:3116', serviceWorkers: 'block', trace: 'retain-on-failure' },
  webServer: [
    { command: 'node tests/appearance-mock-upstream.mjs', port: 3117, reuseExistingServer: false },
    { command: 'npm run dev -- --port 3116', url: 'http://localhost:3116', timeout: 120_000, reuseExistingServer: false,
      env: { WAKERU_API_BASE_URL: 'http://127.0.0.1:3117/api/v1', NEXT_PUBLIC_API_BASE_URL: '/api/v1', WAKERU_TEST_DIST_DIR: '.next/appearance-test', NEXT_TELEMETRY_DISABLED: '1' } },
  ],
});
