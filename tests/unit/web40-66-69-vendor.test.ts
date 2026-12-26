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

test('WEB-69: vendor analytics CSV export includes listing metadata, explicit unknown period boundaries, and generated-date filename', () => {
  const analyticsSrc = fs.readFileSync(
    path.join(root, 'src', 'app', '(vendor)', 'vendor', 'businesses', '[id]', 'analytics', 'page.tsx'),
    'utf8',
  );

  for (const label of [
    "'Listing Name'",
    "'Listing ID'",
    "'Period Start'",
    "'Period End'",
    "'Period Status'",
    "'Reporting Time Zone'",
    "'Generated At'",
  ]) {
    assert.ok(analyticsSrc.includes(label), `Missing CSV row ${label}`);
  }
  assert.match(analyticsSrc, /wakeru-analytics-\$\{safeSlug\}-\$\{timeframe\}-\$\{generatedDate\}\.csv/);
  assert.match(analyticsSrc, /\['Period Start', ''\]/);
  assert.match(analyticsSrc, /\['Period End', ''\]/);
  assert.doesNotMatch(analyticsSrc, /rangeDays - 1/);
});
