import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('GlobalBackground removes dimming overlay at 0% blur and scales dimming above 0%', () => {
  const globalBg = fs.readFileSync(
    path.join(process.cwd(), 'src/design-system/components/GlobalBackground.tsx'),
    'utf8',
  );

  assert.match(globalBg, /const dimPercent =\s*clampedBlur > 0 \? Math\.round\(\(clampedBlur \/ 100\) \* 48\) : 0;/);
  assert.match(globalBg, /\{dimPercent > 0 \?/);
  assert.ok(!globalBg.includes('32%, transparent'));
  assert.ok(!globalBg.includes('34%, transparent'));
});

test('glass-panel surface classes use translucent color-mix(in oklab, ...) overlays rather than opaque fill tokens', () => {
  const globalsCss = fs.readFileSync(
    path.join(process.cwd(), 'src/app/globals.css'),
    'utf8',
  );

  assert.match(globalsCss, /\.glass-panel\s*\{[\s\S]*?color-mix\(in oklab, var\(--token-semantic-colors-surface-raised\) 74%, transparent\)/);
  assert.match(globalsCss, /\.glass-panel-prominent\s*\{[\s\S]*?color-mix\(in oklab, var\(--token-semantic-colors-surface-overlay\) 80%, transparent\)/);
  assert.match(globalsCss, /\.stop-card-article\s*\{[\s\S]*?color-mix\(in oklab, var\(--token-semantic-colors-surface-overlay\) 74%, transparent\)/);
});

test('GlassCard and TripOverviewDashboard apply frosted glass translucency over wallpaper backdrops', () => {
  const glassCard = fs.readFileSync(
    path.join(process.cwd(), 'src/design-system/components/GlassCard.tsx'),
    'utf8',
  );
  const overview = fs.readFileSync(
    path.join(process.cwd(), 'src/app/(traveler)/trips/[id]/TripOverviewDashboard.tsx'),
    'utf8',
  );

  assert.match(glassCard, /hasWallpaperBackdrop\s*=\s*backgroundType === 'image' \|\| backgroundType === 'video'/);
  assert.match(overview, /<GlassCard[\s\S]*?aria-label="Trip spending overview"/);
});
