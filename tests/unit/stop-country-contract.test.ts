import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStopCountryPayload,
  resolveCountryCode,
  resolveCountryName,
} from '../../src/constants/countries.ts';

test('stop-country contract maps Indonesia <-> ID and India <-> IN cleanly', () => {
  assert.equal(resolveCountryCode('Indonesia'), 'ID');
  assert.equal(resolveCountryCode('India'), 'IN');
  assert.equal(resolveCountryCode('id'), 'ID');
  assert.equal(resolveCountryCode('in'), 'IN');

  assert.equal(resolveCountryName('ID', undefined), 'Indonesia');
  assert.equal(resolveCountryName('IN', undefined), 'India');
  assert.equal(resolveCountryName('Indonesia', 'ID'), 'Indonesia');
  assert.equal(resolveCountryName('India', 'IN'), 'India');

  assert.deepEqual(buildStopCountryPayload('Indonesia', 'ID'), { isoCode: 'ID' });
  assert.deepEqual(buildStopCountryPayload('India', 'IN'), { isoCode: 'IN' });
  assert.deepEqual(buildStopCountryPayload('Indonesia', ''), { isoCode: 'ID' });
  assert.deepEqual(buildStopCountryPayload('', ''), {});

  const invalid = buildStopCountryPayload('Atlantis', '');
  assert.equal(invalid.isoCode, undefined);
  assert.match(String(invalid.error), /2-letter ISO code/i);
});
