import assert from 'node:assert/strict';
import test from 'node:test';
import { travelerNavigation } from '../../src/design-system/components/travelerNavigation.ts';

test('traveler groups preserve routes, aliases and collapsed shortcuts', () => {
  const { primary, visible } = travelerNavigation(true, false);
  assert.deepEqual(primary.map(item => item.label), ['Home', 'Search travel']);
  assert.deepEqual(visible.map(group => group.title), ['Trips', 'Finance', 'Discover', 'Profile']);
  const items = [...primary, ...visible.flatMap(group => group.items)];
  assert.deepEqual(items.find(item => item.id === 'invites')?.match, ['/invitations', '/requests']);
  const routes = items.map(item => item.route).sort();
  assert.equal(new Set(routes).size, 20);
  const compact = travelerNavigation(true, true);
  assert.deepEqual(compact.primary.map(item => item.route), ['/dashboard', '/search', '/trips', '/expenses', '/finance']);
  assert.deepEqual([...compact.primary, ...compact.visible.flatMap(group => group.items)].map(item => item.route).sort(), routes);
});

test('marketplace off hides only gated destinations in both layouts', () => {
  for (const collapsed of [false, true]) {
    const { primary, visible } = travelerNavigation(false, collapsed);
    assert.ok(visible.every(group => group.items.length && group.items.length === group.count));
    const routes = [...primary, ...visible.flatMap(group => group.items)].map(item => item.route);
    assert.equal(routes.length, 16);
    for (const path of ['/discover', '/community', '/bookings', '/reminders']) {
      assert.ok(!routes.includes(path));
    }
    assert.ok(routes.includes('/trips'));
    assert.ok(routes.includes('/search'));
    assert.ok(routes.includes('/settings/integrations/mcp'));
  }
});
