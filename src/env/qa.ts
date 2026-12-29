function required(key: string): string {
  const value = process.env[key]?.trim();
  if (!value) throw new Error('Missing QA setting ' + key);
  return value;
}

function target(key: string): URL {
  const raw = required(key);
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('Invalid QA URL for ' + key);
  }
  const host = url.hostname.toLowerCase().replace(/\.+$/, '');
  if (!host || /(^|\.)(wakeru\.net|wakeru\.onrender\.com)$/.test(host) ||
      /(^|[.-])(prod|production)([.-]|$)/.test(host) || url.hash || raw.includes('\\')) {
    throw new Error('Invalid or unsafe QA target for ' + key);
  }
  return url;
}

function origin(key: string): string {
  const url = target(key);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !(local && url.protocol === 'http:')) ||
      url.username || url.password || url.search || url.pathname !== '/') {
    throw new Error('Invalid QA origin for ' + key);
  }
  return url.origin;
}

// Test builds must never silently use the production API fallback. Keep the
// default test transport loopback-only; non-local QA requires explicit QA mode.
export function assertTestApiTarget() {
  if (process.env.NEXT_PUBLIC_APP_ENV !== 'test' && process.env.NODE_ENV !== 'test') return;
  const url = target('WAKERU_API_BASE_URL');
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.username || url.password || url.search || url.pathname !== '/api/v1' ||
      (!local && process.env.WAKERU_QA_MODE !== 'true') ||
      (url.protocol !== 'https:' && !(local && url.protocol === 'http:'))) {
    throw new Error('Invalid or unsafe test WAKERU_API_BASE_URL');
  }
  if (process.env.WAKERU_QA_MODE === 'true' && url.href !== origin('QA_API_ORIGIN') + '/api/v1') {
    throw new Error('Test WAKERU_API_BASE_URL must match QA_API_ORIGIN');
  }
  if (process.env.NEXT_PUBLIC_API_BASE_URL && process.env.NEXT_PUBLIC_API_BASE_URL !== '/api/v1') {
    throw new Error('Test NEXT_PUBLIC_API_BASE_URL must use same-origin /api/v1');
  }
}

export function configureQa() {
  const mode = process.env.WAKERU_QA_MODE;
  if (mode === undefined || mode === 'false') {
    assertTestApiTarget();
    return;
  }
  if (mode !== 'true') throw new Error('Invalid WAKERU_QA_MODE');
  const site = origin('QA_SITE_ORIGIN');
  const api = origin('QA_API_ORIGIN');
  // Next substitutes direct NEXT_PUBLIC_ property references, including
  // aliases, in bundled modules. Object keys are not property references.
  Object.assign(process.env, {
    WAKERU_API_BASE_URL: api + '/api/v1',
    NEXT_PUBLIC_SITE_URL: site,
    NEXT_PUBLIC_API_BASE_URL: '/api/v1',
  });
  assertTestApiTarget();
}
