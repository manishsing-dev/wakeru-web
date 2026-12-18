import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import React from 'react';
import { renderToString } from 'react-dom/server';
import ts from 'typescript';

test('WEB-09 saved wallpaper leaves server card markup stable and preserves the client preference', () => {
  const source = readFileSync('src/design-system/components/GlassCard.tsx', 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true, target: ts.ScriptTarget.ES2022,
  } });
  const state = {backgroundType: 'none', cardStyle: 'solid', cardStyleExplicit: false};
  const require = createRequire(import.meta.url);
  const load = (client: boolean) => {
    const mod: { GlassCard?: React.ComponentType } = {};
    const resolve = (name: string) => {
      if (name === '@/stores/theme.store') return {useThemeStore: {getState: () => state, subscribe: () => () => {}}};
      if (name === '@/components/background-patterns') return {};
      if (client && name === 'react') return {...React, useSyncExternalStore: (_: unknown, get: () => string) => get()};
      return require(name);
    };
    new Function('exports', 'require', outputText)(mod, resolve);
    assert.ok(mod.GlassCard);
    return () => renderToString(React.createElement(mod.GlassCard!));
  };
  const server = load(false);
  const clientSnapshot = load(true);
  const original = server();
  assert.match(original, /card-solid/);
  for (const backgroundType of ['image','video']) {
    state.backgroundType = backgroundType;
    state.cardStyleExplicit = false;
    assert.equal(server(), original);
    assert.match(clientSnapshot(), /glass-panel/);
    state.cardStyleExplicit = true;
    assert.match(clientSnapshot(), /card-solid/);
  }
});
