import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = (path: string) => readFileSync(path, 'utf8');
const dashboard = source('src/app/(traveler)/dashboard/DashboardClient.tsx').split('// \'use client\'')[0];
const trip = source('src/design-system/components/TripCard.tsx');
const carousel = source('src/components/dashboard/TripCarousel.tsx');
const action = source('src/components/dashboard/ActionCenterPreview.tsx');
const finance = source('src/components/dashboard/MoneyOverviewWidget.tsx');
const balance = source('src/design-system/components/ExecutiveBalanceCard.tsx');

test('dashboard-only composition retains actual trip, balance and shortcut controls', () => {
  assert.match(dashboard, /dashboard-primary-grid.*xl:grid-cols-12/);
  assert.match(dashboard, /xl:col-span-7/);
  assert.match(dashboard, /xl:col-span-5/);
  assert.match(dashboard, /<TripCarousel/);
  assert.match(dashboard, /<ExecutiveBalanceCard/);
  assert.match(dashboard, /<CurrencyBalances/);
  assert.match(dashboard, /QUICK_ACTION_CONFIG\.map/);
  assert.match(dashboard, /getDashboardActionRoute\(action\)/);
  assert.match(dashboard, /dashboardUnavailable/);
  assert.match(dashboard, /hasVerifiedBalance/);
  assert.match(carousel, /presentation="dashboard"/);
  assert.match(carousel, /onOpenTrip=\{onOpenTrip\}/);
  assert.match(carousel, /onOpenFinance=\{onOpenFinance\}/);
  assert.match(carousel, /aria-label=\{hasMultiple \? 'Trips carousel'/);
  assert.match(trip, /presentation = 'portrait'/);
  assert.match(trip, /data-trip-card-presentation=\{presentation\}/);
  assert.match(trip, /role="progressbar"/);
  assert.match(trip, /Open finance overview for/);
});

test('compact finance and status strip keep original evidence and links', () => {
  for (const pattern of [/summary\.unread/, /summary\.reviewableOnPage/, /reminders\.pageInfo\?\.activeCount/, /'Checking…'/, /'Unavailable'/, /inbox\.refetch\(\)/, /reminders\.refetch\(\)/, /router\.push\('\/notifications'\)/, /router\.push\('\/reminders'\)/]) assert.match(action, pattern);
  for (const pattern of [/data\.currency === null/, /data\.byCurrency\.map/, /data\.netBalance/, /paidByMe \|\| totalExpenses/, /myShare/, /amountLent/, /amountBorrowed/, /topPeople\.map/, /router\.push\('\/settlements'\)/]) assert.match(finance, pattern);
  assert.match(balance, /Hide balance amounts/);
  assert.match(balance, /How was this calculated/);
  assert.match(balance, /animated=\{!compactLayout\}/);
});
