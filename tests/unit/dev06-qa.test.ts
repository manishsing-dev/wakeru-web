import test from 'node:test';
import assert from 'node:assert/strict';
import { configureQa } from '../../src/env/qa.ts';

test('QA startup rejects missing origins, public targets and non-origin URLs', () => {
  const prior = process.env;
  try {
    for (const key of ['QA_API_ORIGIN', 'QA_SITE_ORIGIN']) {
      for (const value of ['', 'invalid', 'https://wakeru.net', 'https://wakeru.onrender.com.', 'https://qa.invalid/path']) {
        process.env = { NODE_ENV: 'development', WAKERU_QA_MODE: 'true', QA_SITE_ORIGIN: 'https://qa.invalid',
          QA_API_ORIGIN: 'https://api.qa.invalid', [key]: value };
        assert.throws(configureQa, new RegExp(key));
      }
    }
    process.env = { NODE_ENV: 'development', WAKERU_QA_MODE: 'true', QA_SITE_ORIGIN: 'http://localhost:3000',
      QA_API_ORIGIN: 'http://127.0.0.1:4000' };
    configureQa();
    assert.equal(process.env.WAKERU_API_BASE_URL, 'http://127.0.0.1:4000/api/v1');
    assert.equal(process.env.NEXT_PUBLIC_API_BASE_URL, '/api/v1');
    assert.equal(process.env.NEXT_PUBLIC_SITE_URL, 'http://localhost:3000');
    process.env = { NODE_ENV: 'production' };
    configureQa();
    assert.equal(process.env.WAKERU_API_BASE_URL, undefined);
  } finally {
    process.env = prior;
  }
});


test('test-labelled builds cannot fall back to production or bypass the loopback guard', () => {
  const prior = process.env;
  try {
    const baseline = { NODE_ENV: 'production', NEXT_PUBLIC_APP_ENV: 'test' } as const;
    for (const value of ['', 'https://wakeru.onrender.com/api/v1', 'https://www.wakeru.net/api/v1', 'https://qa.invalid/api/v1', 'http://127.0.0.1:8080/wrong', 'http://user:pass@127.0.0.1:8080/api/v1']) {
      process.env = { ...baseline, WAKERU_API_BASE_URL: value };
      assert.throws(configureQa, /WAKERU_API_BASE_URL/);
    }
    process.env = { ...baseline, WAKERU_API_BASE_URL: 'http://127.0.0.1:8080/api/v1', NEXT_PUBLIC_API_BASE_URL: 'https://wakeru.net/api/v1' };
    assert.throws(configureQa, /NEXT_PUBLIC_API_BASE_URL/);
    process.env.NEXT_PUBLIC_API_BASE_URL = '/api/v1';
    configureQa();
    process.env = { ...baseline, WAKERU_QA_MODE: 'true', QA_SITE_ORIGIN: 'https://qa.invalid', QA_API_ORIGIN: 'https://api.qa.invalid' };
    configureQa();
    assert.equal(process.env.WAKERU_API_BASE_URL, 'https://api.qa.invalid/api/v1');
  } finally { process.env = prior; }
});
