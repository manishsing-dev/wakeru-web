import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import ts from 'typescript';

const nodeRequire = createRequire(import.meta.url);
process.env.AUTH_SECRET = 'unit-test-only-bff-signing-secret-not-for-production';

function loadTsModule<T>(relPathFromRoot: string): T {
  const absPath = path.resolve(process.cwd(), relPathFromRoot);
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
  const localRequire = (specifier: string) => {
    if (specifier.startsWith('.')) {
      const candidate = path.resolve(path.dirname(absPath), /\.tsx?$/.test(specifier) ? specifier : `${specifier}.ts`);
      if (fs.existsSync(candidate)) {
        return loadTsModule<Record<string, unknown>>(path.relative(process.cwd(), candidate));
      }
    }
    if (specifier.startsWith('@/')) {
      const candidate = path.resolve(process.cwd(), 'src', `${specifier.slice(2)}.ts`);
      if (fs.existsSync(candidate)) {
        return loadTsModule<Record<string, unknown>>(path.relative(process.cwd(), candidate));
      }
    }
    return nodeRequire(specifier);
  };

  const wrapper = new vm.Script(
    `(function(exports, require, module, __filename, __dirname) { ${transpiled.outputText} })`,
  );
  const fn = wrapper.runInThisContext();
  fn(mod.exports, localRequire, mod, absPath, path.dirname(absPath));
  return mod.exports as T;
}

const bffClient = loadTsModule<{
  isPublicVendorAuthPath: (apiPath: string) => boolean;
}>('src/server/wakeruApiClient.ts');

const vendorModule = loadTsModule<{
  localVendorApi: {
    uploadMediaFile: (
      businessId: string,
      file: File,
      opts?: { mediaType?: string; isCover?: boolean; altText?: string },
    ) => Promise<unknown>;
    uploadKycDocumentFile: (
      businessId: string,
      file: File,
      opts: { documentType: string; expiresAt?: string },
    ) => Promise<unknown>;
    getKycDocumentSignedUrl: (businessId: string, documentId: string) => Promise<unknown>;
  };
}>('src/api/vendor.ts');

const adminModule = loadTsModule<{
  localAdminApi: {
    reviewVerificationDocument: (
      documentId: string,
      data: { status: 'verified' | 'rejected'; rejectionNote?: string },
    ) => Promise<unknown>;
    getVerificationDocumentSignedUrl: (documentId: string) => Promise<unknown>;
  };
}>('src/api/admin.ts');

test('F-03 & F-09: multipart media/KYC uploads, signed preview routes, and per-document admin review dispatch cleanly', async () => {
  assert.equal(
    bffClient.isPublicVendorAuthPath('/vendor/assets/kyc/download?key=k&expires=1&sig=s'),
    true,
  );

  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; method?: string; body: unknown }> = [];

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const body =
      init?.body instanceof FormData
        ? { isFormData: true, documentType: init.body.get('documentType'), mediaType: init.body.get('mediaType') }
        : init?.body
          ? JSON.parse(String(init.body))
          : undefined;
    calls.push({ url, method: init?.method, body });
    return Response.json({ success: true, data: {} }, { status: 200 });
  }) as typeof fetch;

  try {
    const mockFile = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'room.jpg', {
      type: 'image/jpeg',
    });

    await vendorModule.localVendorApi.uploadMediaFile('biz-1', mockFile, {
      mediaType: 'cover',
      isCover: true,
      altText: 'Main exterior',
    });
    await vendorModule.localVendorApi.uploadKycDocumentFile('biz-1', mockFile, {
      documentType: 'id_proof',
      expiresAt: '2030-01-01T23:59:59Z',
    });
    await vendorModule.localVendorApi.getKycDocumentSignedUrl('biz-1', 'doc-1');
    await adminModule.localAdminApi.reviewVerificationDocument('doc-1', {
      status: 'rejected',
      rejectionNote: 'Expired document',
    });
    await adminModule.localAdminApi.getVerificationDocumentSignedUrl('doc-1');

    assert.equal(calls.length, 5);
    assert.ok(calls[0].url.endsWith('/api/v1/vendor/businesses/biz-1/media/upload'));
    assert.equal((calls[0].body as { isFormData?: boolean }).isFormData, true);
    assert.ok(calls[1].url.endsWith('/api/v1/vendor/businesses/biz-1/verification/documents/upload'));
    assert.equal((calls[1].body as { documentType?: string }).documentType, 'id_proof');
    assert.ok(calls[2].url.endsWith('/api/v1/vendor/businesses/biz-1/verification/documents/doc-1/signed-url'));
    assert.ok(calls[3].url.endsWith('/api/v1/admin/verifications/documents/doc-1/review'));
    assert.equal(calls[3].method, 'PATCH');
    assert.deepEqual(calls[3].body, {
      status: 'rejected',
      rejectionNote: 'Expired document',
    });
    assert.ok(calls[4].url.endsWith('/api/v1/admin/verifications/documents/doc-1/signed-url'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});
