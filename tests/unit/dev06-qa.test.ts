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
