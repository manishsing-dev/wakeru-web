import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const root = path.resolve(import.meta.dirname, '..', '..');

test('WEB-40: vendor portfolio passes sort server-side and resets page on change', () => {
  const pageSrc = fs.readFileSync(
    path.join(root, 'src', 'app', '(vendor)', 'vendor', 'page.tsx'),
    'utf8',
  );
  const apiSrc = fs.readFileSync(path.join(root, 'src', 'api', 'vendor.ts'), 'utf8');

  assert.match(pageSrc, /sort:\s*\n?\s*businessSort === 'NAME'/);
  assert.match(pageSrc, /setBusinessSort\(event\.target\.value as BizSort\);\s*setPage\(1\);/);
  assert.doesNotMatch(pageSrc, /left\.localeCompare\(right\)/);
  assert.match(apiSrc, /\.\.\.\(params\?\.sort \? \{ sort: params\.sort \} : \{\}\)/);
});

test('WEB-66: gallery photo reorder uses a single batch request and blocks overlapping actions', () => {
  const mediaSrc = fs.readFileSync(
    path.join(root, 'src', 'app', '(vendor)', 'vendor', 'businesses', '[id]', 'media', 'page.tsx'),
    'utf8',
  );

  assert.match(mediaSrc, /reorderMediaMutation\.mutateAsync\(\{ businessId: id, updates \}\)/);
  assert.doesNotMatch(mediaSrc, /updateMediaOrderMutation/);
  assert.doesNotMatch(mediaSrc, /useUpdateMediaOrder/);
  assert.match(mediaSrc, /if \(reorderMediaMutation\.isPending\) return;/);
});

test('WEB-69: unverified legacy vendor analytics has no fabricated period or export', () => {
  const analyticsSrc=fs.readFileSync(path.join(root,'src','app','(vendor)','vendor','businesses','[id]','analytics','page.tsx'),'utf8');
  const hookSrc=fs.readFileSync(path.join(root,'src','hooks','useLocal.ts'),'utf8');
  assert.match(analyticsSrc,/<Button[^>]*disabled>Export CSV<\/Button>/);
  assert.match(analyticsSrc,/Exact UTC dates and CSV become available only after the current report is verified/);
  assert.match(analyticsSrc,/if\(!report.isError&&report.data\?\.availability==='verified'\)/);
  assert.match(analyticsSrc,/sameClaimScope\(scope,getActiveQueryScope\(\)\)\)downloadReport\(data\)/);
  assert.match(analyticsSrc,/No analytics metrics were requested/);
  assert.doesNotMatch(analyticsSrc,/revenueMajor|adSpendMajor|rangeDays - 1/);
  assert.match(analyticsSrc,/data.period.startAt/);
  assert.match(analyticsSrc,/data.period.endAt/);
  assert.match(hookSrc,/data.vendorId!==verified.vendorId\|\|data.regionCode!==verified.region/);
  assert.match(hookSrc,/verifiedVendorAnalytics\(res.data,verified,businessId,timeframe\)/);
  assert.match(hookSrc,/availability:'report_unverified'/);
});

test('WEB-69 vendor CSV formula-like listing names are treated as literal text before quoting', async () => {
  const { spreadsheetSafeListingName, serializeVendorAnalyticsCsv } = await import('../../src/lib/vendorAnalyticsCsv.ts');
  for (const text of ['=1+1', '+1+1', '-1+1', '@SUM(1)', '  =1+1', '\tFixture', '\rFixture', ' \nFixture', '＝1＋1']) {
    assert.equal(spreadsheetSafeListingName(text), `'${text}`);
  }
  for (const text of ['Fixture, "North"', ' Hotel - One', '']) assert.equal(spreadsheetSafeListingName(text), text);
  assert.equal(serializeVendorAnalyticsCsv([['Listing Name', spreadsheetSafeListingName('Fixture, "North"')], ['Revenue (INR)', '-10.50'], ['Period Start','']]), '"Listing Name","Fixture, ""North"""\r\n"Revenue (INR)","-10.50"\r\n"Period Start",""');
  assert.equal(serializeVendorAnalyticsCsv([['Listing Name', spreadsheetSafeListingName(' =1+1')]]), `"Listing Name","' =1+1"`);
  const source = fs.readFileSync(path.join(root, 'src', 'app', '(vendor)', 'vendor', 'businesses', '[id]', 'analytics', 'page.tsx'), 'utf8');
  // Verified CSV uses only approved labels, counts, canonical timestamps and validated currency groups.
  assert.match(source,/serializeVendorAnalyticsCsv\(analyticsCsvRows\(data\)\)/);
  assert.doesNotMatch(source,/revenueMajor|adSpendMajor/);
  assert.match(source,/if\(!report.isError&&report.data\?\.availability==='verified'\)/);
  assert.match(source,/<Button[^>]*disabled>Export CSV<\/Button>/);
});
