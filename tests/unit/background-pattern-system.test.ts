import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import ts from 'typescript';
import {
  BACKGROUND_PATTERN_STYLES,
  DEFAULT_BACKGROUND_PATTERN,
  isValidPatternStyle,
  normalizeBackgroundPattern,
} from '../../src/components/background-patterns/PatternConfig.ts';
import { getDensityMultiplier } from '../../src/components/background-patterns/PatternTokens.ts';

const nodeRequire = createRequire(import.meta.url);
const moduleCache = new Map<string, unknown>();

function loadTsWithAliases<T>(relPathFromRoot: string): T {
  const absPath = path.resolve(process.cwd(), relPathFromRoot);
  if (moduleCache.has(absPath)) {
    return moduleCache.get(absPath) as T;
  }

  const source = fs.readFileSync(absPath, 'utf-8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
    fileName: absPath,
  });

  const mod: { exports: Record<string, unknown> } = { exports: {} };
  moduleCache.set(absPath, mod.exports);

  const localRequire = (specifier: string) => {
    const resolveBase = (base: string) => {
      for (const candidate of [
        `${base}.ts`,
        `${base}.tsx`,
        path.join(base, 'index.ts'),
      ]) {
        if (fs.existsSync(candidate)) {
          return loadTsWithAliases<Record<string, unknown>>(
            path.relative(process.cwd(), candidate),
          );
        }
      }
      return undefined;
    };

    if (specifier.startsWith('@/')) {
      const resolved = resolveBase(
        path.resolve(process.cwd(), 'src', specifier.slice(2)),
      );
      if (resolved) return resolved;
    }
    if (specifier.startsWith('.')) {
      const resolved = resolveBase(
        path.resolve(path.dirname(absPath), specifier),
      );
      if (resolved) return resolved;
    }
    return nodeRequire(specifier);
  };

  vm.runInNewContext(transpiled.outputText, {
    module: mod,
    exports: mod.exports,
    require: localRequire,
    __filename: absPath,
    __dirname: path.dirname(absPath),
    process,
    console,
    fetch: (...args: Parameters<typeof fetch>) => globalThis.fetch(...args),
    Headers,
    Request,
    Response,
    FormData,
    Blob,
    crypto,
    AbortController,
    AbortSignal,
    URL,
    URLSearchParams,
    setTimeout,
    clearTimeout,
  });

  moduleCache.set(absPath, mod.exports);
  return mod.exports as T;
}

const originalFetch = globalThis.fetch;
const originalWindow = globalThis.window;

function installBrowserEnv() {
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { location: { origin: 'https://wakeru.test' } },
  });
}

test.afterEach(() => {
  const { useThemeStore } = loadTsWithAliases<
    typeof import('../../src/stores/theme.store.ts')
  >('src/stores/theme.store.ts');
  useThemeStore.getState().resetAccountPatternState();
  globalThis.fetch = originalFetch;
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: originalWindow,
  });
});

test('PatternConfig defaults background patterns to OFF and normalizes malformed payloads', () => {
  assert.deepEqual(DEFAULT_BACKGROUND_PATTERN, {
    enabled: false,
    style: 'geometric-orbit',
  });
  assert.equal(isValidPatternStyle('geometric-orbit'), true);
  assert.equal(isValidPatternStyle('unknown'), false);
  assert.equal(
    BACKGROUND_PATTERN_STYLES['geometric-orbit'].name,
    'Geometric Orbit',
  );

  assert.deepEqual(normalizeBackgroundPattern(undefined), {
    enabled: false,
    style: 'geometric-orbit',
  });
  assert.deepEqual(normalizeBackgroundPattern(null), {
    enabled: false,
    style: 'geometric-orbit',
  });
  assert.deepEqual(
    normalizeBackgroundPattern({
      enabled: true,
      style: 'unknown-style' as 'geometric-orbit',
    }),
    { enabled: true, style: 'geometric-orbit' },
  );
  assert.deepEqual(
    normalizeBackgroundPattern({ enabled: true, style: 'geometric-orbit' }),
    { enabled: true, style: 'geometric-orbit' },
  );
});

test('pattern styles and minimal density normalize and scale as expected', () => {
  for (const style of ['geometric-orbit', 'architectural-grid', 'route-arcs'] as const) {
    assert.equal(isValidPatternStyle(style), true);
    assert.equal(BACKGROUND_PATTERN_STYLES[style].id, style);
    assert.deepEqual(normalizeBackgroundPattern({ enabled: true, style }), {
      enabled: true,
      style,
    });
  }

  assert.equal(getDensityMultiplier('minimal'), 0.42);
  assert.equal(getDensityMultiplier('subtle'), 0.68);
  assert.equal(getDensityMultiplier('balanced'), 1);
});

test('useThemeStore keeps pattern OFF by default and isolates account preferences across login/logout/switch', () => {
  const { useThemeStore } = loadTsWithAliases<
    typeof import('../../src/stores/theme.store.ts')
  >('src/stores/theme.store.ts');

  const initialState = useThemeStore.getState();
  assert.equal(initialState.backgroundPattern.enabled, false);
  assert.equal(initialState.backgroundPattern.style, 'geometric-orbit');
  assert.equal(initialState.backgroundPatternLoaded, false);
  assert.equal(initialState.backgroundPatternOwnerId, null);

  // User A logs in with an existing account lacking backgroundPattern -> defaults OFF
  useThemeStore.getState().hydrateFromBackend(
    { themePreset: 'ocean', cardStyle: 'glass' },
    'light',
    { userId: 'user_A' },
  );
  assert.equal(useThemeStore.getState().backgroundPattern.enabled, false);
  assert.equal(useThemeStore.getState().backgroundPattern.style, 'geometric-orbit');
  assert.equal(useThemeStore.getState().backgroundPatternLoaded, true);
  assert.equal(useThemeStore.getState().backgroundPatternOwnerId, 'user_A');

  // User A enables background pattern (preserving preset & card style)
  useThemeStore.getState().setBackgroundPattern(
    { enabled: true, style: 'geometric-orbit' },
    { sync: false, userId: 'user_A' },
  );
  assert.equal(useThemeStore.getState().backgroundPattern.enabled, true);
  assert.equal(useThemeStore.getState().preset, 'ocean');
  assert.equal(useThemeStore.getState().cardStyle, 'glass');

  // Storage rehydration while authenticated does NOT wipe loaded backend pattern
  useThemeStore.getState().rehydrateFromStorage();
  assert.equal(useThemeStore.getState().backgroundPattern.enabled, true);

  // Logout clears account-specific pattern state back to OFF
  useThemeStore.getState().resetAccountPatternState();
  assert.equal(useThemeStore.getState().backgroundPattern.enabled, false);
  assert.equal(useThemeStore.getState().backgroundPattern.style, 'geometric-orbit');
  assert.equal(useThemeStore.getState().backgroundPatternLoaded, false);
  assert.equal(useThemeStore.getState().backgroundPatternOwnerId, null);

  // User B signs in with pattern OFF -> never inherits User A setting
  useThemeStore.getState().hydrateFromBackend(
    {
      themePreset: 'midnight',
      backgroundPattern: { enabled: false, style: 'geometric-orbit' },
    },
    'dark',
    { userId: 'user_B' },
  );
  assert.equal(useThemeStore.getState().backgroundPattern.enabled, false);
  assert.equal(useThemeStore.getState().backgroundPatternOwnerId, 'user_B');
});

test('usersApi.updatePreferences sends validated BFF PUT payload for backgroundPattern toggle', async () => {
  installBrowserEnv();
  const captured: Array<{ url: string; method: string; body: unknown }> = [];

  globalThis.fetch = (async (input, init) => {
    captured.push({
      url: String(input),
      method: String(init?.method || 'GET'),
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    return Response.json({
      success: true,
      data: {
        user: {
          _id: 'user_1',
          email: 'traveler@wakeru.net',
          displayName: 'Traveler',
          role: 'user',
          preferences: {
            appearance: {
              backgroundPattern: { enabled: true, style: 'geometric-orbit' },
            },
          },
        },
      },
    });
  }) as typeof fetch;

  const { usersApi } = loadTsWithAliases<
    typeof import('../../src/api/users.ts')
  >('src/api/users.ts');

  const res = await usersApi.updatePreferences({
    appearance: {
      backgroundPattern: { enabled: true, style: 'geometric-orbit' },
    },
  });

  assert.equal(res.success, true);
  assert.equal(captured.length, 1);
  assert.equal(captured[0].url, '/api/v1/users/preferences');
  assert.equal(captured[0].method, 'PUT');
  assert.deepEqual(captured[0].body, {
    appearance: {
      backgroundPattern: { enabled: true, style: 'geometric-orbit' },
    },
  });
});

test('Global Background Pattern architecture, accessibility, rollback, and surface wiring contracts hold', () => {
  const root = path.resolve(process.cwd());
  const readRel = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

  const authCtxSrc = readRel('src/features/auth/AuthContext.tsx');
  const usersHookSrc = readRel('src/hooks/useUsers.ts');
  const bgComponentSrc = readRel(
    'src/components/background-patterns/BackgroundPattern.tsx',
  );
  const surfaceSrc = readRel(
    'src/components/background-patterns/PatternSurface.tsx',
  );
  const globalBgSrc = readRel('src/design-system/components/GlobalBackground.tsx');
  const adminShellSrc = readRel('src/features/admin/AdminShell.tsx');
  const settingsSectionSrc = readRel(
    'src/features/appearance/BackgroundPatternSettingsSection.tsx',
  );
  const appearanceClientSrc = readRel(
    'src/app/(traveler)/appearance/AppearanceClient.tsx',
  );
  const globalsCssSrc = readRel('src/app/globals.css');

  // Auth lifecycle & account isolation
  assert.ok(authCtxSrc.includes('resetAccountPatternState()'));
  assert.ok(authCtxSrc.includes('{ userId: resolvedUser._id }'));

  // Optimistic update & rollback on API failure
  assert.ok(usersHookSrc.includes('useUpdateBackgroundPatternPreference'));
  assert.ok(usersHookSrc.includes('onMutate'));
  assert.ok(usersHookSrc.includes('onError'));
  assert.ok(usersHookSrc.includes('context?.prevPattern'));

  // Accessibility & zero-pointer-interception
  assert.ok(bgComponentSrc.includes('aria-hidden="true"'));
  assert.ok(bgComponentSrc.includes('pointer-events-none'));
  assert.ok(bgComponentSrc.includes('useSyncExternalStore'));
  assert.ok(bgComponentSrc.includes('React.memo(function BackgroundPattern'));
  assert.ok(bgComponentSrc.includes('getPreserveAspectRatio(resolvedPlacement)'));
  assert.ok(bgComponentSrc.includes('xMaxYMin slice'));
  assert.ok(bgComponentSrc.includes('xMinYMin slice'));
  assert.ok(bgComponentSrc.includes('xMaxYMax slice'));
  assert.ok(surfaceSrc.includes('isolate overflow-hidden'));

  // Portal & shell wiring + Appearance section copy
  assert.ok(globalBgSrc.includes('BackgroundPattern'));
  assert.ok(adminShellSrc.includes('BackgroundPattern'));
  assert.ok(appearanceClientSrc.includes('BackgroundPatternSettingsSection'));
  assert.ok(settingsSectionSrc.includes('Background Patterns'));
  assert.ok(settingsSectionSrc.includes('Decorative Background Patterns'));

  // Theme adaptation & high-contrast handling in globals.css
  assert.ok(globalsCssSrc.includes('--pattern-fill-core'));
  assert.ok(globalsCssSrc.includes('--token-semantic-colors-pattern-primary'));
  assert.ok(globalsCssSrc.includes('--token-semantic-colors-pattern-secondary'));
  assert.ok(globalsCssSrc.includes('light-dark('));
  assert.ok(globalsCssSrc.includes('@media (forced-colors: active)'));
  assert.ok(
    globalsCssSrc.includes(
      '.vendor-portal-theme .wakeru-pattern-layer[data-pattern-variant="canvas"]',
    ),
  );

  // All 14 presets match TripSplitNative light/dark polarity and design tokens
  const tokensJson = JSON.parse(readRel('src/design-system/tokens/tokens.json')) as {
    themePresets: Record<string, { colorScheme: string }>;
    semantic: { colors: Record<string, { themes?: Record<string, string> }> };
  };
  const { THEME_PRESET_META } = loadTsWithAliases<
    typeof import('../../src/stores/theme.store.ts')
  >('src/stores/theme.store.ts');
  const layoutSrc = readRel('src/app/layout.tsx');

  const expectedDarkPresets = ['dark', 'midnight', 'obsidian', 'emerald', 'amethyst'];
  for (const [presetKey, cfg] of Object.entries(tokensJson.themePresets)) {
    const isDark = cfg.colorScheme === 'dark';
    assert.equal(
      THEME_PRESET_META[presetKey as keyof typeof THEME_PRESET_META].isDark,
      isDark,
      `THEME_PRESET_META.${presetKey}.isDark must match tokens.json colorScheme`,
    );
    assert.ok(
      tokensJson.semantic.colors['pattern.primary']?.themes?.[presetKey],
      `tokens.json missing pattern.primary for ${presetKey}`,
    );
    assert.ok(
      tokensJson.semantic.colors['pattern.secondary']?.themes?.[presetKey],
      `tokens.json missing pattern.secondary for ${presetKey}`,
    );
  }
  const darkListMatch = layoutSrc.match(/darkPresetsList\s*=\s*\[([\s\S]*?)\];/);
  assert.ok(darkListMatch, 'layout.tsx must define darkPresetsList');
  for (const lightPreset of ['monochrome', 'gold', 'titanium']) {
    assert.equal(
      darkListMatch[1].includes(`'${lightPreset}'`),
      false,
      `Light preset "${lightPreset}" must not be in darkPresetsList`,
    );
  }
  for (const darkPreset of expectedDarkPresets) {
    assert.ok(
      darkListMatch[1].includes(`'${darkPreset}'`),
      `Dark preset "${darkPreset}" must be in darkPresetsList`,
    );
  }
});

test('backend saved solid is authoritative even with a wallpaper', () => {
  const { useThemeStore } = loadTsWithAliases<
    typeof import('../../src/stores/theme.store.ts')
  >('src/stores/theme.store.ts');
  useThemeStore.getState().hydrateFromBackend(
    { cardSurfaceStyle: 'solid', backgroundType: 'image' },
    'light',
    { userId: 'material-test-account' },
  );
  assert.equal(useThemeStore.getState().cardStyle, 'solid');
  assert.equal(useThemeStore.getState().cardStyleExplicit, true);
  assert.equal(useThemeStore.getState().backgroundType, 'image');
});
