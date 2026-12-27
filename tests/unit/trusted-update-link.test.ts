import test from 'node:test';
import assert from 'node:assert/strict';
import { trustedUpdateLink, trustedBroadcastLink, trustedReleaseLink, normalizeNotificationActionUrl } from '../../src/lib/trustedUpdateLink.ts';

test('trusted app update links restrict downloads to official known channels', () => {
  for (const url of [
    'https://wakeru.net/download', 'https://www.wakeru.net/',
    'https://github.com/wakeru-app/releases/releases/latest/download/TripSplit.apk',
    'https://github.com/manishsing-dev/TripSplitNativeApp/releases/tag/v1.2.3',
    'https://play.google.com/store/apps/details?id=com.wakeru.tripsplit',
  ]) assert.equal(trustedUpdateLink(url), url);
  for (const url of ['https://wakeru.net.evil.test/download','https://wakeru.net@evil.test/download','https://wakeru.net/download?next=https://evil.test','https://wakeru.net/%64ownload','https://github.com/other/repo/releases/latest/download/app.apk','https://github.com/wakeru-app/releases/releases/tag/..','intent://evil','javascript:alert(1)','/notifications']) assert.equal(trustedUpdateLink(url), null);
  assert.equal(trustedBroadcastLink('/notifications'), '/notifications');
  const apk = 'https://github.com/wakeru-app/releases/releases/latest/download/TripSplit.apk';
  assert.equal(trustedReleaseLink(apk, 'android'), apk);
  assert.equal(trustedReleaseLink(apk, 'ios'), null);
  assert.equal(trustedReleaseLink(apk, 'web'), null);
});

test('internal notification navigation rejects network-path and encoded redirect forms', () => {
  assert.equal(normalizeNotificationActionUrl('/trips/trip-a/settle'), '/settlements/trip-a');
  assert.equal(normalizeNotificationActionUrl('/trips/trip-a/expenses/exp-a'), '/expenses/exp-a');
  assert.equal(normalizeNotificationActionUrl('/notifications'), '/notifications');
  for (const url of ['//evil.test/path','/\\evil.test/path','/%2fevil.test','/%5cevil.test','/%252fevil.test','/\n/evil.test','https://evil.test','javascript:alert(1)']) assert.equal(normalizeNotificationActionUrl(url), null);
});
