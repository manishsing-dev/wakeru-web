import { defineConfig } from '@playwright/test';
import appearance from './playwright.appearance.config';

export default defineConfig({
  ...appearance,
  testMatch: 'mcp-permissions-wak-perm-001.spec.ts',
  outputDir: './test-results/mcp-qa',
  use: { ...appearance.use, screenshot: 'only-on-failure' },
});
