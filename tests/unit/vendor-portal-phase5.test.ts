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

const vendorModule = loadTsModule<{
  localVendorApi: {
    getBusinessMembers: (businessId: string) => Promise<unknown>;
    inviteBusinessMember: (businessId: string, data: { email: string; role: 'manager' | 'staff' }) => Promise<unknown>;
    updateBusinessMember: (businessId: string, memberId: string, data: { role?: 'manager' | 'staff' }) => Promise<unknown>;
    removeBusinessMember: (businessId: string, memberId: string) => Promise<unknown>;
    getInvoices: () => Promise<unknown>;
    createSupportTicket: (data: { category: string; priority: string; subject: string; description: string }) => Promise<unknown>;
    replySupportTicket: (ticketId: string, body: string) => Promise<unknown>;
  };
}>('src/api/vendor.ts');

const adminModule = loadTsModule<{
  localAdminApi: {
    getPayoutAccounts: (params?: { kycStatus?: string }) => Promise<unknown>;
    reviewPayoutAccountKyc: (accountId: string, data: { status: 'VERIFIED' | 'REJECTED'; payoutsEnabled?: boolean }) => Promise<unknown>;
    updatePayoutBatchStatus: (batchId: string, data: { status: 'PAID_OUT' }) => Promise<unknown>;
    generatePayoutBatchInvoice: (batchId: string) => Promise<unknown>;
    updateSupportTicketStatus: (ticketId: string, data: { status: string; resolutionNote?: string }) => Promise<unknown>;
  };
}>('src/api/admin.ts');

test('Phase 5 contracts (F-11, F-13, F-15): team RBAC, support tickets, admin payout KYC & GST invoices', async () => {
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
    await vendorModule.localVendorApi.getBusinessMembers('biz-1');
    await vendorModule.localVendorApi.inviteBusinessMember('biz-1', {
      email: 'staff@wakeru.net',
      role: 'staff',
    });
    await vendorModule.localVendorApi.updateBusinessMember('biz-1', 'mem-9', { role: 'manager' });
    await vendorModule.localVendorApi.removeBusinessMember('biz-1', 'mem-9');

    await vendorModule.localVendorApi.createSupportTicket({
      category: 'payout',
      priority: 'high',
      subject: 'Settlement question',
      description: 'Need GST invoice copy for March batch',
    });
    await vendorModule.localVendorApi.replySupportTicket('tkt-1', 'Attached UTR confirmation.');
    await vendorModule.localVendorApi.getInvoices();

    await adminModule.localAdminApi.getPayoutAccounts({ kycStatus: 'SUBMITTED' });
    await adminModule.localAdminApi.reviewPayoutAccountKyc('acc-1', {
      status: 'VERIFIED',
      payoutsEnabled: true,
    });
    await adminModule.localAdminApi.updatePayoutBatchStatus('pout-1', { status: 'PAID_OUT' });
    await adminModule.localAdminApi.generatePayoutBatchInvoice('pout-1');
    await adminModule.localAdminApi.updateSupportTicketStatus('tkt-1', {
      status: 'resolved',
      resolutionNote: 'Invoice issued',
    });

    assert.ok(calls.some((c) => c.url.includes('/vendor/businesses/biz-1/members') && c.method === 'POST'));
    assert.ok(calls.some((c) => c.url.includes('/vendor/businesses/biz-1/members/mem-9') && c.method === 'PATCH'));
    assert.ok(calls.some((c) => c.url.includes('/vendor/businesses/biz-1/members/mem-9') && c.method === 'DELETE'));
    assert.ok(calls.some((c) => c.url.includes('/vendor/support/tickets') && c.method === 'POST'));
    assert.ok(calls.some((c) => c.url.includes('/vendor/invoices') && c.method === 'GET'));
    assert.ok(calls.some((c) => c.url.includes('/admin/payouts/accounts/acc-1/kyc') && c.method === 'PATCH'));
    assert.ok(calls.some((c) => c.url.includes('/admin/payouts/batches/pout-1/invoice') && c.method === 'POST'));
    assert.ok(calls.some((c) => c.url.includes('/admin/support/tickets/tkt-1/status') && c.method === 'PATCH'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});
