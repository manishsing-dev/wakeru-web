import { test, expect } from '@playwright/test';
import path from 'node:path';
import fs from 'node:fs';

const base = 'http://localhost:3116';
const screenshots = path.join(process.cwd(), 'test-results', 'trip-card-screenshots');
const members = ['Manish', 'Aarav', 'Maya'].map((name, i) => ({ userId: `user_${i}`, name }));
const trips = [
  { id: 'goa', title: 'Goa Weekend', destination: 'Goa, India', coverImage: '/heroImg.png', totalSpent: 51800, totalBudget: 80000, memberCount: 3, members },
  { id: 'alps', title: 'Alpine Escape', destination: 'Swiss Alps', coverImage: '/image.png', totalSpent: 24000, totalBudget: 20000, memberCount: 2, members: members.slice(0, 2) },
  { id: 'coast', title: 'Coastal Road Trip with a very long expedition title for overflow testing', destination: 'Portugal', coverImage: '/missing-trip-cover.png', totalSpent: 0, memberCount: 1, members: members.slice(0, 1) },
].map(trip => ({ ...trip, _id: trip.id, tripId: trip.id, name: trip.title, startDate: '2026-12-18T00:00:00.000Z', endDate: '2026-12-31T00:00:00.000Z', daysLeft: 15, baseCurrency: 'INR', status: 'active' }));

test('shared trip cards: light grid, dark dashboard, small-screen layout and finance navigation', async ({ context, page, baseURL }) => {
  test.skip(baseURL !== base, 'Run with the isolated trip-card config');
  fs.mkdirSync(screenshots, { recursive: true });
  let theme = 'light';
  await context.addCookies([{ name: 'wakeru_access_token', value: 'qa_user_token', url: base }]);
  await context.addInitScript(() => localStorage.setItem('wakeru_consent_preferences_v1', JSON.stringify({ hasRecordedDecision: true, source: 'banner', updatedAt: new Date().toISOString(), location: false, camera: false, contacts: false, marketing: false, analytics: false })));
  await page.route('https://images.unsplash.com/**', route => route.abort());
  await page.route('**/missing-trip-cover.png', route => route.abort());
  await page.route('**/api/**', async route => {
    const url = route.request().url();
    const okay = (data: unknown) => route.fulfill({ json: { success: true, data } });
    if (url.includes('/api/readiness')) return route.fulfill({ json: { ready: true } });
    if (url.includes('/auth/me')) return okay({ user: { id: 'usr_qa', _id: 'usr_qa', name: 'QA Traveler', role: 'user', roles: ['user'], email: 'qa@example.test', activeMode: 'customer', preferences: { theme, defaultCurrency: 'INR', appearance: { themePreset: theme, backgroundType: 'color', seasonalThemesEnabled: false } } }, vendor: null, hasVendorAccount: false, regionCode: 'IN' });
    if (url.includes('/dashboard')) return okay({ stats: { totalTripsCount: 3 }, balances: { totalOwed: 0, totalLent: 5000, netBalance: 5000, baseCurrency: 'INR' }, activeTrips: trips, recentlyCompleted: [], recentExpenses: [], monthlyTrend: [], categories: [], pendingActions: [], quickStats: { totalTrips: 3, activeTripsCount: 3, totalExpenses: 1 } });
    if (url.includes('/trips')) return okay({ trips, pagination: { page: 1, limit: 10, totalPages: 1, totalCount: 3 } });
    if (url.includes('/config/seasonal-theme')) return okay({ theme: null });
    return okay({});
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/trips/all');
  const cards = page.locator('[data-trip-card]');
  await expect(cards).toHaveCount(3, { timeout: 60_000 });
  await expect(cards.first()).toHaveAttribute('data-trip-card-mode', 'light');
  await expect(cards.first()).toContainText('65%');
  await expect(cards.nth(1).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
  await expect(cards.nth(1)).toContainText('120%');
  await expect(cards.nth(2)).toContainText('No budget set');
  await expect(cards.first().getByRole('link', { name: 'Open trip Goa Weekend' })).toHaveAttribute('href', '/trips/goa');
  await expect(cards.nth(2).locator('img[src="/heroImg.png"]')).toBeVisible();
  await page.screenshot({ animations: 'disabled', path: path.join(screenshots, 'Wakeru_Trip_Cards_Desktop_Light.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/trips/all');
  await expect(cards).toHaveCount(3);
  await expect.poll(async () => cards.first().evaluate(el => el.getBoundingClientRect().left)).toBeLessThan(30);
  expect(await cards.first().evaluate(el => el.getBoundingClientRect().right)).toBeLessThanOrEqual(390);
  await page.screenshot({ animations: 'disabled', path: path.join(screenshots, 'Wakeru_Trip_Cards_Mobile_Light.png') });
  theme = 'dark';
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/dashboard');
  const carousel = page.getByRole('region', { name: 'Trips carousel' });
  await expect(carousel.locator('[data-trip-card]')).toHaveCount(3, { timeout: 60_000 });
  await expect(carousel.locator('[data-trip-card]').first()).toHaveAttribute('data-trip-card-mode', 'immersive');
  await carousel.scrollIntoViewIfNeeded();
  await page.screenshot({ animations: 'disabled', path: path.join(screenshots, 'Wakeru_Trip_Cards_Desktop_Dark.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  await carousel.scrollIntoViewIfNeeded();
  await page.screenshot({ animations: 'disabled', path: path.join(screenshots, 'Wakeru_Trip_Cards_Mobile_Dark.png') });
  await carousel.focus();
  await carousel.press('ArrowRight');
  await expect(page.getByRole('tab', { name: /View trip 2 of 3/ })).toHaveAttribute('aria-selected', 'true');
  await carousel.press('ArrowLeft');
  await expect(page.getByRole('tab', { name: /View trip 1 of 3/ })).toHaveAttribute('aria-selected', 'true');
  await carousel.getByRole('button', { name: 'Open finance overview for Goa Weekend' }).click({ noWaitAfter: true });
  await expect(page).toHaveURL(/\/finance/, { timeout: 30_000 });
});
