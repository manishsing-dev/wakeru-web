import { defineConfig } from '@playwright/test';
import path from 'node:path';
import appearance from './playwright.appearance.config';

const baseURL = 'http://localhost:3136';

export default defineConfig({
  ...appearance,
  expect: { timeout: 60_000 },
  webServer: [
    { command: 'node tests/appearance-mock-upstream.mjs', port: 3137, env: { WAKERU_MOCK_PORT: '3137' } },
    {
      command: 'npm run dev -- --webpack --port 3136',
      url: baseURL,
      timeout: 420_000,
      env: {
        WAKERU_API_BASE_URL: 'http://127.0.0.1:3137/api/v1',
        NEXT_PUBLIC_API_BASE_URL: '/api/v1',
        WAKERU_TEST_DIST_DIR: '.next/mcp-test',
        NEXT_TELEMETRY_DISABLED: '1',
        NEXT_FONT_GOOGLE_MOCKED_RESPONSES: path.resolve('tests/mcp-fonts.cjs'),
      },
    },
  ],
  testMatch: process.env.NEXT_PUBLIC_CONNECT_QA === 'true' ? ['planner-contacts-wak19-wak05.spec.ts'] : ['mcp-permissions-wak-perm-001.spec.ts', 'community-templates.spec.ts'],
  outputDir: './test-results/mcp-qa',
  use: { ...appearance.use, baseURL, screenshot: 'only-on-failure' },
});
