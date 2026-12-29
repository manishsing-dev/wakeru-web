import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import ts from 'typescript';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const nodeRequire = createRequire(import.meta.url);

function loadTsModule<T>(relPathFromRoot: string, realReact = false): T {
  const absPath = path.resolve(process.cwd(), relPathFromRoot);
  const source = fs.readFileSync(absPath, 'utf-8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.React,
      esModuleInterop: true,
    },
    fileName: absPath,
  });

  const mod: { exports: Record<string, unknown> } = { exports: {} };
  const stubs: Record<string, unknown> = {
    react: {
      default: { createElement: () => null },
      useId: () => 'id1',
      useMemo: (fn: () => unknown) => fn(),
      memo: (c: unknown) => c,
    },
    '@/components/background-patterns': { BackgroundPattern: () => null },
    '@/components/dashboard/DashboardArtwork': { HeroHorizonBackdrop: () => null },
  };

  const localRequire = (specifier: string) => {
    if (specifier === 'react' && realReact) return nodeRequire('react');
    if (specifier === './SeasonalExperience') return loadTsModule('src/components/theming/SeasonalExperience.tsx', realReact);
    if (stubs[specifier]) return stubs[specifier];
    if (specifier === '@/constants/backgroundImages') {
      return loadTsModule<Record<string, unknown>>('src/constants/backgroundImages.ts');
    }
    return nodeRequire(specifier);
  };

  const wrapper = new vm.Script(
    `(function(exports, require, module, __filename, __dirname) { ${transpiled.outputText} })`,
  );
  const fn = wrapper.runInThisContext();
  fn(mod.exports, localRequire, mod, absPath, path.dirname(absPath));
  return mod.exports as unknown as T;
}

const backdropMod = loadTsModule<{
  shouldApplySeasonalTheme: (p: {
    surface: 'dashboard' | 'landing'; theme: typeof BASE_XMAS;
    userWallpaperActive?: boolean; seasonalDisabled?: boolean; nowMs?: number;
  }) => boolean;
  resolveSeasonalWallpaperSrc: (t: { wallpaperKey: string | null; wallpaperUrl: string | null }) => string | null;
}>('src/components/theming/ThemeBackdrop.tsx');

const BASE_XMAS = {
  id: 'sthm_1',
  slug: 'xmas',
  name: 'Christmas',
  presetKey: 'christmas',
  targetSurface: 'both',
  wallpaperKey: 'cover_12',
  wallpaperUrl: null,
  wallpaperMeta: null,
  circlePattern: { enabled: true, style: 'geometric-orbit', opacity: 0.72, density: 'balanced', ornamentCircles: true },
  accentPreset: 'christmas',
  decorations: { treeEnabled: true, treeScale: 'md', ornamentCount: 5, snowDots: true, dashboardIntensity: 'subtle' },
  startsAt: new Date(Date.now() - 60_000).toISOString(),
  endsAt: new Date(Date.now() + 3600_000).toISOString(),
  version: 1,
};

test('Seasonal theme surface targeting, expiry fallback, user wallpaper precedence, and opt-out rules', () => {
  // Non-Christmas scenes can be scheduled with the neutral preset, but no
  // legacy default theme activates animations automatically.
  assert.equal(backdropMod.shouldApplySeasonalTheme({ surface: 'landing', theme: { ...BASE_XMAS, presetKey: 'default' } }), false);
  assert.equal(backdropMod.shouldApplySeasonalTheme({ surface: 'landing', theme: { ...BASE_XMAS, presetKey: 'default', decorations: { ...BASE_XMAS.decorations, scene: 'camping' } } as typeof BASE_XMAS }), true);
  // Active theme applies on both surfaces for user with default look
  assert.equal(backdropMod.shouldApplySeasonalTheme({ surface: 'landing', theme: BASE_XMAS }), true);
  assert.equal(
    backdropMod.shouldApplySeasonalTheme({
      surface: 'dashboard',
      theme: BASE_XMAS,
      userWallpaperActive: false,
      seasonalDisabled: false,
    }),
    true,
  );

  // Explicit personal user wallpaper wins on dashboard
  assert.equal(
    backdropMod.shouldApplySeasonalTheme({
      surface: 'dashboard',
      theme: BASE_XMAS,
      userWallpaperActive: true,
      seasonalDisabled: false,
    }),
    false,
  );

  // User opt-out hides seasonal decorations cleanly without affecting landing
  assert.equal(
    backdropMod.shouldApplySeasonalTheme({
      surface: 'dashboard',
      theme: BASE_XMAS,
      userWallpaperActive: false,
      seasonalDisabled: true,
    }),
    false,
  );
  assert.equal(
    backdropMod.shouldApplySeasonalTheme({
      surface: 'landing',
      theme: BASE_XMAS,
      userWallpaperActive: true,
      seasonalDisabled: true,
    }),
    true,
  );

  // Landing-only theme never bleeds onto dashboard and vice-versa
  assert.equal(
    backdropMod.shouldApplySeasonalTheme({
      surface: 'dashboard',
      theme: { ...BASE_XMAS, targetSurface: 'landing' },
    }),
    false,
  );
  assert.equal(
    backdropMod.shouldApplySeasonalTheme({
      surface: 'landing',
      theme: { ...BASE_XMAS, targetSurface: 'dashboard' },
    }),
    false,
  );

  // Expired theme falls back to default immediately
  assert.equal(
    backdropMod.shouldApplySeasonalTheme({
      surface: 'landing',
      theme: { ...BASE_XMAS, endsAt: new Date(Date.now() - 1000).toISOString() },
    }),
    false,
  );

  // Safe wallpaper resolution blocks data:/javascript: URLs
  assert.ok(backdropMod.resolveSeasonalWallpaperSrc(BASE_XMAS)?.startsWith('https://'));
  assert.equal(
    backdropMod.resolveSeasonalWallpaperSrc({
      wallpaperKey: null,
      wallpaperUrl: 'data:text/html,<script>alert(1)</script>',
    }),
    null,
  );
});

const schedule = loadTsModule<{
  toScheduleLocal: (iso: string, tz: string) => string;
  fromScheduleLocal: (local: string, tz: string) => string | null;
  validateScheduleWindow: (start: string | null, end: string | null, schedule: boolean, now: number) => string | null;
}>('src/features/appearance/seasonalSchedule.ts');

test('seasonal timestamps honor selected timezone, reject DST gaps/ambiguity and require valid expiry', () => {
  assert.equal(schedule.toScheduleLocal('2026-12-24T18:30:00Z', 'Asia/Kolkata'), '2026-12-25T00:00');
  assert.equal(schedule.fromScheduleLocal('2026-12-25T00:00', 'Asia/Kolkata'), '2026-12-24T18:30:00.000Z');
  assert.equal(schedule.fromScheduleLocal('2026-03-08T02:30', 'America/New_York'), null);
  assert.equal(schedule.fromScheduleLocal('2026-11-01T01:30', 'America/New_York'), null);
  const now = Date.parse('2026-12-20T00:00:00Z');
  assert.equal(schedule.validateScheduleWindow('2026-12-24T18:30:00Z', '2026-12-26T18:30:00Z', true, now), null);
  assert.ok(schedule.validateScheduleWindow('2026-12-24T18:30:00Z', null, true, now));
  assert.ok(schedule.validateScheduleWindow('2026-12-24T18:30:00Z', '2026-12-22T18:30:00Z', true, now));
  assert.ok(schedule.validateScheduleWindow(null, '2026-12-19T00:00:00Z', false, now));
});

test('malformed dates fail closed and schedule boundaries are inclusive/exclusive', () => {
  const nowMs = Date.parse('2026-12-24T18:30:00Z');
  const theme = { ...BASE_XMAS, startsAt: '2026-12-24T18:30:00Z', endsAt: '2026-12-24T18:31:00Z' };
  assert.equal(backdropMod.shouldApplySeasonalTheme({ surface: 'landing', theme, nowMs: nowMs - 1 }), false);
  assert.equal(backdropMod.shouldApplySeasonalTheme({ surface: 'landing', theme, nowMs }), true);
  assert.equal(backdropMod.shouldApplySeasonalTheme({ surface: 'landing', theme, nowMs: nowMs + 60000 }), false);
  assert.equal(backdropMod.shouldApplySeasonalTheme({ surface: 'landing', theme: { ...theme, endsAt: 'bad' }, nowMs }), false);
});

const catalog = loadTsModule<{ WALLPAPER_CATALOG: Array<{id: string, url: string, group: string}>; wallpaperPreviewUrl: (url: string) => string }>('src/features/appearance/wallpaperCatalog.ts');
const original = loadTsModule<{ BACKGROUND_IMAGE_MAP: Record<string, string> }>('src/constants/backgroundImages.ts');
test('gallery exposes every original key and URL exactly once, with small Pexels previews', () => {
  assert.deepEqual(Object.fromEntries(catalog.WALLPAPER_CATALOG.map(item => [item.id, item.url])), original.BACKGROUND_IMAGE_MAP);
  assert.equal(new Set(catalog.WALLPAPER_CATALOG.map(item => item.id)).size, catalog.WALLPAPER_CATALOG.length);
  assert.match(catalog.wallpaperPreviewUrl(original.BACKGROUND_IMAGE_MAP.cover_94), /w=640/);
  assert.equal(catalog.wallpaperPreviewUrl(original.BACKGROUND_IMAGE_MAP.cover_1), original.BACKGROUND_IMAGE_MAP.cover_1);
});

test('allowlisted travel scene renders a bounded, decorative local SVG; missing or unknown config is off', () => {
  const { SeasonalExperience } = loadTsModule<typeof import('../../src/components/theming/SeasonalExperience.tsx')>('src/components/theming/SeasonalExperience.tsx', true);
  const palette = { primary: '#064e3b', secondary: '#9f1239', gold: '#d97706', snow: '#ffffff' };
  for (const scene of ['snowfall', 'ice-skating', 'camping', 'fishing', 'resting'] as const) {
    const result = renderToStaticMarkup(React.createElement(SeasonalExperience, { scene, palette }));
    assert.match(result, new RegExp('data-seasonal-experience="' + scene + '"'));
    assert.match(result, /aria-hidden="true"/);
    assert.doesNotMatch(result, /<script|<image|https?:\/\//);
    assert.ok(result.length < 6500);
  }
  for (const scene of ['none', undefined, 'invalid'] as const) {
    assert.equal(renderToStaticMarkup(React.createElement(SeasonalExperience, { scene: scene as never, palette })), '');
  }
  const css = fs.readFileSync('src/app/globals.css', 'utf8');
  assert.match(css, /@media \(prefers-reduced-motion: no-preference\)\s*\{\s*\.seasonal-snow-fall/);
});
