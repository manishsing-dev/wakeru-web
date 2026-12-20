import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { computeEffectiveRolloutRows } from '../../src/features/admin/rolloutPreview.ts';

const root = path.resolve(import.meta.dirname, '..', '..');

test('WEB-24: computes effective rollout ON/OFF state across two regions and two clients and marks unavailable flags explicitly', () => {
  const regions = [
    {
      regionCode: 'IN',
      displayName: 'India',
      marketplaceEnabled: true,
      checkoutEnabled: true,
      readOnlyMode: false,
    },
    {
      regionCode: 'EU',
      displayName: 'Europe',
      marketplaceEnabled: true,
      checkoutEnabled: false,
      readOnlyMode: true,
    },
  ];

  const rows = computeEffectiveRolloutRows(
    { marketplaceEnabled: true, vendorRegistrationEnabled: true, adsEnabled: false },
    regions,
  );
  assert.equal(rows.length, 4);

  const inWeb = rows.find((r) => r.regionCode === 'IN' && r.client.startsWith('Web'))!;
  const inMobile = rows.find((r) => r.regionCode === 'IN' && r.client.startsWith('Mobile'))!;
  assert.equal(inWeb.marketplace, 'ON');
  assert.equal(inWeb.checkout, 'ON');
  assert.equal(inWeb.vendorRegistration, 'ON');
  assert.equal(inWeb.ads, 'OFF');
  assert.equal(inMobile.marketplace, 'ON');
  assert.match(inMobile.observationNote, /stale cache/i);

  const euWeb = rows.find((r) => r.regionCode === 'EU' && r.client.startsWith('Web'))!;
  assert.equal(euWeb.marketplace, 'OFF');
  assert.equal(euWeb.checkout, 'OFF');
  assert.equal(euWeb.vendorRegistration, 'OFF');
  assert.match(euWeb.observationNote, /Read-only override/);

  const unavailableRows = computeEffectiveRolloutRows(null, regions);
  for (const row of unavailableRows) {
    assert.equal(row.marketplace, 'UNAVAILABLE');
    assert.equal(row.checkout, 'UNAVAILABLE');
    assert.equal(row.vendorRegistration, 'UNAVAILABLE');
    assert.equal(row.ads, 'UNAVAILABLE');
    assert.match(row.observationNote, /unavailable/i);
  }
});

test('WEB-54: campaign form renders cost preview estimate and two-step review before creating draft', () => {
  const src = fs.readFileSync(
    path.join(root, 'src', 'app', '(vendor)', 'vendor', 'businesses', '[id]', 'campaigns', 'page.tsx'),
    'utf8',
  );

  assert.match(src, /Cost Preview \(Estimate\)/);
  assert.match(src, /Projected Maximum Charge \(Estimate\)/);
  assert.match(src, /Math\.min\(totalMinor, dailyMinor \* durationDays\)/);
  assert.match(src, /if \(!reviewingCost\)\s*\{\s*setReviewingCost\(true\);\s*return;\s*\}/);
  assert.match(src, /Review Cost Summary/);
  assert.match(src, /Confirm & Create Draft/);
  assert.match(src, /Edit Details/);
});
