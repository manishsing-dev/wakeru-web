// Offline component integration. Uses the real report panel and formatters,
// replacing data hooks and design primitives to avoid a running Next server.
const test = process.getBuiltinModule('node:test');

test('switch currency and download selected year without combining currencies', async () => {
  const [{ default: fs }, { default: assert }, { default: ts }, { chromium }] = await Promise.all([
    import('node:fs'), import('node:assert/strict'), import('typescript'), import('playwright'),
  ]);
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ acceptDownloads: true });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    await page.route('**/*', route => route.abort());
    await page.setContent('<main></main>');
    const modules = {
      react: 'react/cjs/react.production.js',
      scheduler: 'scheduler/cjs/scheduler.production.js',
      'react-dom': 'react-dom/cjs/react-dom.production.js',
      'react-dom/client': 'react-dom/cjs/react-dom-client.production.js',
      'react/jsx-runtime': 'react/cjs/react-jsx-runtime.production.js',
    };
    await page.addScriptTag({ content: 'window.lib = {}; window.require = name => lib[name];' });
    const install = async (name, code) => page.addScriptTag({
      content: '(function(exports){' + code + '\n})(lib[' + JSON.stringify(name) + '] = {});',
    });
    for (const [name, file] of Object.entries(modules)) await install(name, fs.readFileSync('node_modules/' + file, 'utf8'));
    await page.evaluate(() => {
      const h = lib.react.createElement;
      const wrap = p => h('div', null, p.children);
      const fixtures = { currency: null, summary: { netSavings: null }, byCurrency: ['KWD','JPY'].map(currency => ({
        currency, summary: { netSavings: currency === 'KWD' ? 0.001 : 123, totalExpense: 2, totalIncome: 3, averageMonthlyExpense: 1 },
        categoryBreakdown: [], goals: { totalSaved: 0 }, transactionCount: 2, averageDaily: 1, monthlyReports: [],
      })) };
      lib['@/hooks/useFinance'] = {
        useMonthlyReport: () => ({ data: fixtures }), useYearlyReport: () => ({ data: fixtures }),
        useExportTransactions: () => ({ mutateAsync: async options => {
          window.requested = options;
          return new Blob(['Amount,Currency\n0.001,KWD\n123,JPY'], { type: 'text/csv' });
        } }),
      };
      lib['@/stores/region.store'] = { useRegionStore: { getState: () => ({ locale: 'en-US' }) } };
      lib['@/stores/toast.store'] = { showToast: { success() {}, fromError(err) { throw err; } } };
      lib['@/components/charts/Charts'] = { SimpleBarChart: wrap };
      const ui = '@/design-system/components/';
      for (const key of ['Typography','Card','GlassCard','Badge','AppIcon']) lib[ui + key] = { [key]: wrap };
      lib[ui + 'Button'] = { Button: p => h('button', { onClick: p.onClick }, p.children) };
      lib[ui + 'SegmentedControl'] = { SegmentedTabs: p => h('button', { onClick: () => p.onChange('yearly') }, 'Annual') };
    });
    for (const [name, file] of Object.entries({
      './money': 'src/lib/money.ts', '@/lib/formatters': 'src/lib/formatters.ts',
      '@/lib/financeReports': 'src/lib/financeReports.ts',
      panel: 'src/app/(traveler)/finance/_components/FinanceReportsPanel.tsx',
    })) {
      await install(name, ts.transpileModule(fs.readFileSync(file,'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
      }).outputText);
    }
    await page.evaluate(() => lib['react-dom/client'].createRoot(document.querySelector('main'))
      .render(lib.react.createElement(lib.panel.FinanceReportsPanel, { month: '2026-02', currency: 'KWD' })));
    await page.getByText(/0\.001/).first().waitFor();
    await page.locator('select').selectOption('JPY');
    await page.getByText(/123/).first().waitFor();
    assert.doesNotMatch(await page.locator('main').innerText(), /0\.001/);
    await page.getByRole('button', { name: 'Annual' }).click();
    await page.getByText('Prev Year').click();
    const download = page.waitForEvent('download');
    await page.getByText('Export CSV (all currencies)').click();
    const file = await download;
    assert.match(file.suggestedFilename(), /2025.*csv$/);
    assert.equal(fs.readFileSync(await file.path(), 'utf8'), 'Amount,Currency\n0.001,KWD\n123,JPY');
    const range = await page.evaluate(() => window.requested);
    assert.equal(range.startDate, '2025-01-01T00:00:00.000Z');
    assert.equal(range.endDate, '2025-12-31T23:59:59.999Z');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
