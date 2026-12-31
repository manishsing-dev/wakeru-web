import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

type Manifest = Array<{
  package: string;
  version: string;
  license: string;
  licenseFile: string;
  licenseSha256: string;
  assets: Array<{ file: string; bytes: number; sha256: string }>;
}>;

const dir = join(process.cwd(), 'public/fonts/wakeru-v1');
const css = readFileSync('src/app/local-fonts.css', 'utf8');
const layout = readFileSync('src/app/layout.tsx', 'utf8');
const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')) as Manifest;
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');

test('source-licensed fonts match committed WOFF2 assets and checksums', () => {
  assert.equal(manifest.length, 4);
  const referenced = new Set(Array.from(css.matchAll(/url\(\/fonts\/wakeru-v1\/([a-z0-9-]+\.woff2)\)/g), (m) => m[1]));
  const expected = new Set<string>();
  for (const group of manifest) {
    assert.equal(group.license, 'OFL-1.1');
    const license = readFileSync(join(dir, group.licenseFile));
    assert.match(license.toString(), /SIL OPEN FONT LICENSE/i);
    assert.equal(sha(license), group.licenseSha256);
    for (const asset of group.assets) {
      const bytes = readFileSync(join(dir, asset.file));
      assert.equal(bytes.subarray(0, 4).toString(), 'wOF2');
      assert.equal(bytes.length, asset.bytes);
      assert.equal(sha(bytes), asset.sha256);
      expected.add(asset.file);
    }
  }
  assert.deepEqual(referenced, expected);
});

test('layout preloads only the two local default faces and preserves design tokens', () => {
  assert.doesNotMatch(layout, /next\/font\/google|fonts\.googleapis\.com|fonts\.gstatic\.com/);
  assert.doesNotMatch(css, /url\(\s*['"]?https?:/);
  const preloads = Array.from(layout.matchAll(/rel="preload" href="(\/fonts\/wakeru-v1\/[^"]+\.woff2)"/g), (m) => m[1]);
  assert.deepEqual(preloads, [
    '/fonts/wakeru-v1/bricolage-grotesque-latin-wght-normal.woff2',
    '/fonts/wakeru-v1/instrument-sans-latin-wght-normal.woff2',
  ]);
  for (const token of ['display', 'body', 'mono', 'sans']) assert.match(css, new RegExp('--font-loaded-' + token + ':'));
  assert.match(css, /unicode-range:/);
  assert.match(css, /font-display: swap/);
});
