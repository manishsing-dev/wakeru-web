import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const screen = readFileSync('src/app/(traveler)/plans/PlansClient.tsx', 'utf8');
const api = readFileSync('src/api/subscription.ts', 'utf8');

test('current release plan comparison does not expose or dispatch checkout', () => {
  assert.match(screen, /Online purchases are unavailable in this release/);
  assert.match(screen, /Purchases unavailable/);
  assert.doesNotMatch(screen, /createCheckout\(|simulatePurchase\(|window\.location\.href|Continue to Checkout|Plan Updated/);
  assert.match(screen, /cancelSubscription\(/);
  assert.match(screen, /refetchEntitlements\(/);
});

test('subscription client fails closed without posting to old backend endpoints', () => {
  assert.match(api, /SUBSCRIPTION_CHECKOUT_DEFERRED/);
  assert.match(api, /SUBSCRIPTION_SIMULATION_DISABLED/);
  assert.doesNotMatch(api, /apiClient\.post\('\/subscription\/(?:checkout|simulate-purchase)'/);
  assert.match(api, /apiClient\.get\('\/subscription\/entitlements'/);
  assert.match(api, /apiClient\.post\('\/subscription\/cancel'/);
});
