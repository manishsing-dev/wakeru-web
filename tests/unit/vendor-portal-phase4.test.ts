import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import ts from 'typescript';

const nodeRequire = createRequire(import.meta.url);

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

const statusModel = loadTsModule<{
  resolveUnifiedBusinessLifecycle: (input: Record<string, unknown>) => {
    stage: string;
    isPubliclyVisible: boolean;
    canSubmitForReview: boolean;
    isLiveOrApproved: boolean;
  };
  resolveServiceStatusPresentation: (input: Record<string, unknown>) => {
    status: string;
    label: string;
    variant: string;
    canSubmit: boolean;
  };
}>('src/features/vendor/statusModel.ts');

const vendorModule = loadTsModule<{
  localVendorApi: {
    getSetupChecklist: (businessId: string) => Promise<unknown>;
    sendPhoneOtp: (phone: string) => Promise<unknown>;
    verifyPhoneOtp: (code: string, phone?: string) => Promise<unknown>;
    submitServiceForReview: (serviceId: string) => Promise<unknown>;
  };
}>('src/api/vendor.ts');

const adminModule = loadTsModule<{
  localAdminApi: {
    getServicesQueue: (params?: { status?: string; page?: number; limit?: number }) => Promise<unknown>;
    reviewService: (serviceId: string, action: 'approve' | 'reject', reason?: string) => Promise<unknown>;
  };
}>('src/api/admin.ts');

test('Phase 4 status model & BFF contracts: checklist, phone OTP, hybrid service approval & admin service review', async () => {
  assert.equal(statusModel.resolveUnifiedBusinessLifecycle({ kycState: 'DRAFT', status: 'draft' }).stage, 'draft');
  assert.equal(statusModel.resolveUnifiedBusinessLifecycle({ kycState: 'KYC_SUBMITTED' }).stage, 'submitted');
  assert.equal(
    statusModel.resolveUnifiedBusinessLifecycle({ verificationStatus: 'REJECTED', rejectionReason: 'Missing PAN' }).stage,
    'changes_requested',
  );
  assert.equal(
    statusModel.resolveUnifiedBusinessLifecycle({ kycState: 'APPROVED_LIVE', verificationStatus:'verified', status: 'active',isOpen:true }).stage,
    'live',
  );

  assert.equal(statusModel.resolveUnifiedBusinessLifecycle({status:'active',verificationStatus:'verified',kycState:'DRAFT',isOpen:true}).isPubliclyVisible,false);
  assert.equal(statusModel.resolveUnifiedBusinessLifecycle({status:'active',verificationStatus:'verified',kycState:'APPROVED_LIVE'}).isPubliclyVisible,false);
  assert.equal(statusModel.resolveServiceStatusPresentation({}).label,'Status unavailable');
  assert.equal(statusModel.resolveServiceStatusPresentation({ status: 'pending_review' }).label, 'Pending Review');
  assert.equal(statusModel.resolveServiceStatusPresentation({ status: 'rejected' }).canSubmit, true);
  assert.equal(statusModel.resolveServiceStatusPresentation({ status: 'published', isAvailable:true }).variant, 'success');

  const calls: Array<{ url: string; method: string; body?: unknown }> = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = init?.method || 'GET';
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : init?.body;
    calls.push({ url, method, body });
    return new Response(JSON.stringify({ success: true, data: {} }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    await vendorModule.localVendorApi.getSetupChecklist('biz-42');
    await vendorModule.localVendorApi.sendPhoneOtp('+919876543210');
    await vendorModule.localVendorApi.verifyPhoneOtp('123456', '+919876543210');
    await vendorModule.localVendorApi.submitServiceForReview('svc-11');
    await adminModule.localAdminApi.getServicesQueue({ status: 'pending_review', page: 1, limit: 20 });
    await adminModule.localAdminApi.reviewService('svc-11', 'reject', 'Needs clearer unit pricing');

    const checklistCall = calls.find((c) => c.url.includes('/vendor/businesses/biz-42/setup-checklist'));
    assert.ok(checklistCall && checklistCall.method === 'GET');

    const sendOtpCall = calls.find((c) => c.url.includes('/vendor/phone/otp/send'));
    assert.ok(sendOtpCall && sendOtpCall.method === 'POST');
    assert.deepEqual(sendOtpCall.body, { phone: '+919876543210' });

    const verifyOtpCall = calls.find((c) => c.url.includes('/vendor/phone/otp/verify'));
    assert.ok(verifyOtpCall && verifyOtpCall.method === 'POST');
    assert.deepEqual(verifyOtpCall.body, { code: '123456', phone: '+919876543210' });

    const submitSvcCall = calls.find((c) => c.url.includes('/vendor/services/svc-11/submit'));
    assert.ok(submitSvcCall && submitSvcCall.method === 'POST');

    const adminQueueCall = calls.find((c) => c.url.includes('/admin/services'));
    assert.ok(adminQueueCall && adminQueueCall.method === 'GET');

    const adminReviewCall = calls.find((c) => c.url.includes('/admin/services/svc-11/review'));
    assert.ok(adminReviewCall && adminReviewCall.method === 'PATCH');
    assert.deepEqual(adminReviewCall.body, {
      action: 'reject',
      reason: 'Needs clearer unit pricing',
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});
