import { defineConfig } from '@playwright/test';
import local from './playwright.mcp.config';
export default defineConfig({
  ...local,
  testMatch: 'expense-save-wak23.spec.ts',
  outputDir: './test-results/expense-qa',
});
