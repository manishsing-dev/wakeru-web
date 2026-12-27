import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';
const baseURL = 'http://localhost:3220';
export default defineConfig({
  testDir: './tests',
  testMatch: /(?:login-wak38|startup-readiness|overview-report-wak14-wak24|planner-contacts-wak19-wak05|expense-save-wak23|booking-sync-wak|spend-reconciliation-wak|analytics-currency-wak|members-invite-wak|map-lifecycle-wak|expense-note-privacy-wak|community-copy-wak|vendor-precision-wak|finance-summary-fx-wak|budget-category-period-wak|planner-stop-fx-wak|settlement-reversal-wak13|settlement-export-status-wak|public-trip-analytics-wak14|vendor-a11y-wak|vendor-web33-web46|vendor-onboarding-and-stepup|admin-web17-web21|vendor-web55-web60)\.spec\.ts$/,
  timeout: 240_000, expect:{timeout:45_000}, workers:1, reporter:'list', outputDir:'./test-results/meeting-local',
  use:{
    ...devices['Desktop Chrome'], baseURL, serviceWorkers:'block', trace:'retain-on-failure',
    launchOptions:{
      executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
      args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1'],
    },
  },
  webServer:[
    {command:'node tests/appearance-mock-upstream.mjs',port:3120,env:{WAKERU_MOCK_PORT:'3120'},reuseExistingServer:false},
    {command:'npm run dev -- --webpack --hostname 127.0.0.1 --port 3220',port:3220,timeout:420_000,reuseExistingServer:false,env:{
      WAKERU_QA_MODE:'true', QA_SITE_ORIGIN:baseURL, QA_API_ORIGIN:'http://127.0.0.1:3120',
      WAKERU_API_BASE_URL:'http://127.0.0.1:3120/api/v1',NEXT_PUBLIC_API_BASE_URL:'/api/v1',
      NEXT_PUBLIC_FIREBASE_API_KEY:'mock-key',NEXT_PUBLIC_FIREBASE_PROJECT_ID:'mock-project',
      NEXT_PUBLIC_FIREBASE_APP_ID:'mock-app',NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN:'mock.example.test',
      WAKERU_TEST_DIST_DIR:'.next/wak-qa',NEXT_TELEMETRY_DISABLED:'1',
      NEXT_FONT_GOOGLE_MOCKED_RESPONSES:path.resolve('tests/mcp-fonts.cjs'),
      WAKERU_BFF_SECRET:'qa-meeting-local-fixture-only-not-a-real-secret',
      AUTH_SECRET:'qa-meeting-local-fixture-only-not-a-real-auth-secret',
    }},
  ],
});
