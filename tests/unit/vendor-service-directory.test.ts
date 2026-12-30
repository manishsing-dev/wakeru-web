import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { requireVendorServiceDirectory, vendorServiceDirectoryState, vendorCatalogServiceCount } from '../../src/lib/vendorServiceDirectory.ts';

const ok = <T>(data: T[]) => ({ data, isSuccess: true, isError: false, isFetching: false });
const pending = { isSuccess: false, isError: false, isFetching: true };
const failed = { isSuccess: false, isError: true, isFetching: false };
const service = { id: 'qa-service' };

describe('Vendor service setup directory', () => {
  it('accepts the actual successful array envelope, not inferred empty data', () => {
    assert.deepEqual(requireVendorServiceDirectory({ success: true, data: [] }), []);
    assert.deepEqual(requireVendorServiceDirectory({ success: true, data: [service] }), [service]);
    for (const raw of [null, [], {}, { success: false, data: [] }, { success: true, data: null }, { success: true, data: {} }, { success: true, data: [null] }, { success: true, data: [{}] }, { success: true, data: [service, service] }]) {
      assert.throws(() => requireVendorServiceDirectory(raw), /could not be verified/);
    }
  });
  it('does not render empty while either directory is pending or failed', () => {
    assert.equal(vendorServiceDirectoryState(ok([]), pending).state, 'loading');
    assert.equal(vendorServiceDirectoryState(pending, ok([])).state, 'loading');
    assert.equal(vendorServiceDirectoryState(ok([]), failed).state, 'unavailable');
    assert.equal(vendorServiceDirectoryState(failed, ok([])).state, 'unavailable');
    assert.equal(vendorServiceDirectoryState(failed, failed).state, 'unavailable');
    assert.equal(vendorServiceDirectoryState(ok([]), ok([])).state, 'empty');
    assert.equal(vendorServiceDirectoryState({ ...ok([]), isFetching: true }, ok([])).state, 'loading');
  });
  it('preserves existing visible-row fallback and makes partial evidence explicit', () => {
    for (const result of [vendorServiceDirectoryState(ok([service]), failed), vendorServiceDirectoryState(failed, ok([service])), vendorServiceDirectoryState(pending, ok([service]))]) {
      assert.deepEqual(result.rows, [service]);
      assert.equal(result.state, 'rows');
      assert.equal(result.incomplete, true);
    }
    const both = vendorServiceDirectoryState(ok([]), ok([service]));
    assert.deepEqual(both.rows, [service]);
    assert.equal(both.incomplete, false);
    assert.deepEqual(vendorServiceDirectoryState(ok([service]), ok([{ id: 'secondary' }])).rows, [service]);
  });
});

it('shows a catalog count only from a verified listing-detail read', () => {
  assert.equal(vendorCatalogServiceCount(pending), 'Checking…');
  assert.equal(vendorCatalogServiceCount(failed), 'Unavailable');
  assert.equal(vendorCatalogServiceCount({ ...failed, data: [service] }), 'Unavailable');
  assert.equal(vendorCatalogServiceCount(ok([])), 0);
  assert.equal(vendorCatalogServiceCount(ok([service])), 1);
});
