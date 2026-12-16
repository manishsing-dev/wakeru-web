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
  shouldApplySeasonalTheme: (p: any) => boolean;
  resolveSeasonalWallpaperSrc: (t: any) => string | null;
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
