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

test('Planner renders over transparent layout with GlassCard panels and bounded scroll containers', () => {
  const workspace = fs.readFileSync(
    path.join(process.cwd(), 'src/app/(traveler)/trips/[id]/TravelPlanWorkspace.tsx'),
    'utf8',
  );
  const timeline = fs.readFileSync(
    path.join(process.cwd(), 'src/app/(traveler)/trips/[id]/TripItineraryTimeline.tsx'),
    'utf8',
  );
  const prep = fs.readFileSync(
    path.join(process.cwd(), 'src/app/(traveler)/trips/[id]/TravelPlanPreparationSections.tsx'),
    'utf8',
  );

  assert.ok(!workspace.includes('#faf8f3'));
  assert.match(workspace, /<GlassCard/);
  assert.match(timeline, /max-h-\[400px\][\s\S]*?overflow-y-auto/);
  assert.match(prep, /max-h-\[min\(36rem,58vh\)\][\s\S]*?overflow-y-auto/);
});

test('Notifications and settlements retain internal scrolling; friends uses full-width natural-height panels', () => {
  const notifications = fs.readFileSync(
    path.join(process.cwd(), 'src/app/(traveler)/notifications/NotificationsClient.tsx'),
    'utf8',
  );
  const settlements = fs.readFileSync(
    path.join(process.cwd(), 'src/app/(traveler)/settlements/SettlementsListClient.tsx'),
    'utf8',
  );
  const friends = fs.readFileSync(
    path.join(process.cwd(), 'src/app/(traveler)/friends/FriendsClient.tsx'),
    'utf8',
  );

  for (const src of [notifications, settlements]) {
    assert.match(src, /lg:h-\[calc\(100dvh-7\.5rem\)\][\s\S]*?lg:overflow-hidden/);
    assert.match(src, /lg:overflow-y-auto/);
  }
  assert.match(friends, /className="workspace-page space-y-4"/);
  assert.doesNotMatch(friends, /lg:h-\[calc\(100dvh-7\.5rem\)\]/);
  assert.match(friends, /items-start gap-4 lg:grid-cols-12/);
  assert.match(notifications, /<GlassCard[\s\S]*?pattern="header"/);
});
