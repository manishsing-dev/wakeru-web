import test from 'node:test';
import assert from 'node:assert/strict';

const BACKEND_URL = process.env.NEXT_PUBLIC_API_BASE_URL || 'https://wakeru.onrender.com/api/v1';

const RUN_LIVE_INTEGRATION = process.env.RUN_LIVE_INTEGRATION === 'true';

test(
  'Backend Health & Reachability - Verifies live backend responds with standard envelope',
  { skip: !RUN_LIVE_INTEGRATION },
  async () => {
    const res = await fetch(`${BACKEND_URL}/auth/me`, {
      method: 'GET',
      headers: {
        'Accept': 'application/json',
      },
      signal: AbortSignal.timeout(15000),
    });

    // An unauthenticated request to /auth/me should return 401 Unauthorized with standard error envelope
    assert.strictEqual(res.status, 401, 'Should return 401 Unauthorized for unauthenticated call');
    const json = await res.json();
    assert.strictEqual(json.success, false, 'Should have success: false envelope');
    assert.ok(json.error, 'Should contain error object');
  },
);

test(
  'Backend Health & Reachability - Verifies protected trips endpoint requires authentication',
  { skip: !RUN_LIVE_INTEGRATION },
  async () => {
    const res = await fetch(`${BACKEND_URL}/trips`, {
      method: 'GET',
      headers: {
        'Accept': 'application/json',
      },
      signal: AbortSignal.timeout(15000),
    });

    assert.strictEqual(res.status, 401);
    const json = await res.json();
    assert.strictEqual(json.success, false);
    assert.ok(json.error);
  },
);
