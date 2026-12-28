import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import ts from 'typescript';

const nodeRequire = createRequire(import.meta.url);
const moduleCache = new Map<string, unknown>();

function loadTsModule<T>(relPathFromRoot: string): T {
  const absPath = path.resolve(process.cwd(), relPathFromRoot);
  if (moduleCache.has(absPath)) {
    return moduleCache.get(absPath) as T;
  }

  const source = fs.readFileSync(absPath, 'utf-8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
    fileName: absPath,
  });

  const mod: { exports: Record<string, unknown> } = { exports: {} };
  moduleCache.set(absPath, mod.exports);

  const localRequire = (specifier: string) => {
    const resolveBase = (base: string) => {
      for (const candidate of [...(/\.tsx?$/.test(base) ? [base] : []), `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')]) {
        if (fs.existsSync(candidate)) {
          return loadTsModule<Record<string, unknown>>(
            path.relative(process.cwd(), candidate),
          );
        }
      }
      return undefined;
    };

    if (specifier.startsWith('@/')) {
      const resolved = resolveBase(path.resolve(process.cwd(), 'src', specifier.slice(2)));
      if (resolved) return resolved;
    }
    if (specifier.startsWith('.')) {
      const resolved = resolveBase(path.resolve(path.dirname(absPath), specifier));
      if (resolved) return resolved;
    }
    return nodeRequire(specifier);
  };

  vm.runInNewContext(transpiled.outputText, {
    module: mod,
    exports: mod.exports,
    require: localRequire,
    __filename: absPath,
    __dirname: path.dirname(absPath),
    process,
    console,
    fetch: (...args: Parameters<typeof fetch>) => globalThis.fetch(...args),
    Headers,
    Request,
    Response,
    FormData,
    Blob,
    crypto,
    AbortController,
    AbortSignal,
    URL,
    URLSearchParams,
    setTimeout,
    clearTimeout,
  });

  return mod.exports as T;
}

test('DPDP consent defaults strictly to OFF for every optional category', () => {
  const consentMod = loadTsModule<typeof import('@/lib/consent')>('src/lib/consent.ts');

  assert.deepEqual(
    { ...consentMod.DEFAULT_OPTIONAL_CONSENT },
    {
      location: false,
      camera: false,
      contacts: false,
      marketing: false,
      analytics: false,
    },
  );

  const rejected = consentMod.buildRejectNonEssentialConsent();
  assert.equal(Object.values(rejected).every((v) => v === false), true);

  const accepted = consentMod.buildAcceptAllConsent();
  assert.equal(Object.values(accepted).every((v) => v === true), true);
  assert.equal(consentMod.OPTIONAL_CONSENT_DESCRIPTORS.length, 5);
});

test('DPDP Privacy Policy markdown, /privacy-policy page, /settings/privacy page, and ConsentBanner exist cleanly', () => {
  const root = process.cwd();
  const policyMd = fs.readFileSync(path.join(root, 'PRIVACY_POLICY.md'), 'utf-8');
  assert.equal(policyMd.includes('Digital Personal Data Protection Act, 2023'), true);
  assert.equal(policyMd.includes('Data Protection Board of India'), true);
  assert.equal(policyMd.includes('6 to 8 years'), true);
  assert.equal(policyMd.includes('under 18'), true);

  assert.equal(fs.existsSync(path.join(root, 'src/app/privacy-policy/page.tsx')), true);
  assert.equal(fs.existsSync(path.join(root, 'src/app/settings/privacy/page.tsx')), true);

  const settingsSrc = fs.readFileSync(
    path.join(root, 'src/components/privacy/ConsentSettingsClient.tsx'),
    'utf-8',
  );
  assert.equal(settingsSrc.includes('Save preferences'), true);
  assert.equal(settingsSrc.includes('Request my data'), true);
  assert.equal(settingsSrc.includes('Delete my account'), true);

  const bannerSrc = fs.readFileSync(
    path.join(root, 'src/components/privacy/ConsentBanner.tsx'),
    'utf-8',
  );
  assert.equal(bannerSrc.includes('Accept all'), true);
  assert.equal(bannerSrc.includes('Customize'), true);
  assert.equal(bannerSrc.includes('Reject non-essential'), true);
});
