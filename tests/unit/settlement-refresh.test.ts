import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import ts from 'typescript';

const nodeRequire = createRequire(import.meta.url);
const source = readFileSync('src/app/(traveler)/settlements/SettlementsListClient.tsx', 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
});

for (const failure of ['settlements', 'ledger']) {
  test('a failed ' + failure + ' refresh hides cached totals and offers retry', () => {
    const mocks: Record<string, unknown> = {
      'next/navigation': { useRouter: () => ({}), useSearchParams: () => new URLSearchParams() },
      '@/features/auth/AuthContext': { useAuth: () => ({ user: { id: 'user' } }) },
      '@/stores/region.store': { useRegionStore: () => 'INR' },
      '@/lib/dashboardNavigation': { normalizeSettlementTab: () => 'pending' },
      '@/hooks/useSettlements': {
        useMySettlements: () => ({ data: { transactions: [] }, isError: failure === 'settlements' }),
        useLedgerBalances: () => ({ data: { netPayable: 123 }, isError: failure === 'ledger' }),
      },
      '@/design-system/components/Feedback': { RetryErrorState: () => 'retry-required' },
      '@/lib/formatters': { formatCurrency: () => 'stale', getInitials: () => '' },
    };
    const components = new Proxy({}, { get: () => () => 'cached-view' });
    const exports: Record<string, () => React.ReactElement> = {};
    runInNewContext(outputText, {
      exports, URLSearchParams,
      require: (id: string) => id.startsWith('react') ? nodeRequire(id) : mocks[id] ?? components,
    });
    assert.equal(renderToStaticMarkup(createElement(exports.SettlementsListClient)), 'retry-required');
  });
}
