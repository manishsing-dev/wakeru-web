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

for (const mode of ['settlements', 'legacy', 'ledger']) {
  test('mixed currencies suppress combined ledger values, source=' + mode, () => {
    const byCurrency = [
      { currency: 'USD', totalOwed: 4, totalReceivable: 0 },
      { currency: 'INR', totalOwed: 6, totalReceivable: 0 },
    ];
    const data = {
      summary: mode === 'settlements' ? { byCurrency } : {},
      transactions: mode === 'ledger' ? [] : byCurrency.map(({ currency, totalOwed }) => ({
        from: 'user', baseCurrency: currency, amountBase: totalOwed, tripId: currency,
      })),
    };
    const mocks: Record<string, unknown> = {
      'next/navigation': { useRouter: () => ({}), useSearchParams: () => new URLSearchParams() },
      '@/features/auth/AuthContext': { useAuth: () => ({ user: { id: 'user' } }) },
      '@/stores/region.store': { useRegionStore: () => 'INR' },
      '@/lib/dashboardNavigation': { normalizeSettlementTab: () => 'pending' },
      '@/hooks/useSettlements': {
        useMySettlements: () => ({ data }),
        useLedgerBalances: () => ({ data: mode === 'ledger' ? {
          baseCurrency: null, status: 'mixed', netPayable: null,
          byCurrency: byCurrency.map(({ currency, totalOwed }) => ({
            baseCurrency: currency, netPayable: totalOwed, netReceivable: 0,
            counterparties: [{
              counterpartyId: 'same-friend', counterpartyName: 'Alex',
              direction: 'you_owe', netAmount: totalOwed, status: 'pending',
            }],
          })),
        } : { baseCurrency: 'USD', netPayable: 10, counterparties: [] } }),
      },
      '@/lib/formatters': { formatCurrency: (n: number, c: string) => c + n, getInitials: () => '' },
    };
    const components = new Proxy({}, { get: () => ({ children }: React.PropsWithChildren) => children ?? null });
    const exports: Record<string, () => React.ReactElement> = {};
    runInNewContext(outputText, {
      exports, URLSearchParams,
      require: (id: string) => id.startsWith('react') ? nodeRequire(id) : mocks[id] ?? components,
    });
    const html = renderToStaticMarkup(createElement(exports.SettlementsListClient));
    assert.doesNotMatch(html, /USD10|Net Position/);
    assert.match(html, /USD4/);
    assert.match(html, /INR6/);
    assert.match(html, mode === 'legacy' ? /Review each trip separately/ : /You owe USD4/);
    if (mode === 'ledger') {
      assert.match(html, /−USD4/);
      assert.match(html, /−INR6/);
    }
  });
}

test('dashboard keeps opposing debts in separate currency rows', () => {
  const source = readFileSync('src/components/finance/CurrencyBalances.tsx', 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  });
  const exports: typeof import('../../src/components/finance/CurrencyBalances') = {} as typeof import('../../src/components/finance/CurrencyBalances');
  runInNewContext(outputText, {
    exports,
    require: (id: string) => id.startsWith('react') ? nodeRequire(id) : {
      formatCurrency: (n: number, c: string) => c + n,
    },
  });
  const html = renderToStaticMarkup(createElement(exports.CurrencyBalances, { groups: [
    { baseCurrency: 'JPY', totalOwed: 10, totalLent: 0, netBalance: -10 },
    { baseCurrency: 'USD', totalOwed: 0, totalLent: 10, netBalance: 10 },
  ] }));
  assert.match(html, /Net JPY-10/);
  assert.match(html, /Net USD10/);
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
