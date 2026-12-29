import test from 'node:test';
import assert from 'node:assert/strict';
import { canManagePlatformRoles, isAdminUser } from '../../src/lib/roleHelpers.ts';

test('only primary superadmin can manage platform roles; canonical admin membership is insufficient', () => {
  assert.equal(canManagePlatformRoles({ role: 'superadmin', roles: ['customer', 'admin'] }), true);
  assert.equal(canManagePlatformRoles({ role: 'admin', roles: ['customer', 'admin'] }), false);
  assert.equal(canManagePlatformRoles({ role: 'customer', roles: ['customer', 'admin'] }), false);
  assert.equal(canManagePlatformRoles({ role: 'vendor', roles: ['customer', 'vendor'] }), false);
  assert.equal(canManagePlatformRoles(null), false);
  // Existing general admin portal access is not changed by this UI restriction.
  assert.equal(isAdminUser({ role: 'admin' }), true);
});
