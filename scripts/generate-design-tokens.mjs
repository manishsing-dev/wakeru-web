import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sourcePath = resolve(root, 'src/design-system/tokens/tokens.json');
const cssPath = resolve(root, 'src/app/design-tokens.generated.css');
const typesPath = resolve(root, 'src/design-system/tokens/generated.ts');
const source = JSON.parse(readFileSync(sourcePath, 'utf8'));
const checkOnly = process.argv.includes('--check');
const themeNames = Object.keys(source.themePresets || {});
if (themeNames.length !== 16) {
  throw new Error(`Expected 16 theme presets, received ${themeNames.length}`);
}

const kebab = (value) => value
  .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
  .replace(/[^a-zA-Z0-9]+/g, '-')
  .replace(/^-|-$/g, '')
  .toLowerCase();
const flatten = (group, values) => Object.entries(values).map(([name, value]) => ({
  group,
  name,
  value,
}));
const primitiveTokens = Object.entries(source.primitives)
  .flatMap(([group, values]) => flatten(group, values));
const semanticTokens = Object.entries(source.semantic)
  .flatMap(([group, values]) => flatten(group, values));
const componentTokens = Object.entries(source.components)
  .flatMap(([group, values]) => flatten(group, values));
const domainTokens = Object.entries(source.domains)
  .flatMap(([group, values]) => flatten(group, values));

function tokenVariable(tier, group, name) {
  const prefix = tier === 'primitive'
    ? `--token-primitive-${kebab(group)}`
    : `--token-${tier}-${kebab(group)}`;
  const suffix = kebab(name);
  return `${prefix}-${suffix}`;
}

function resolveReference(reference) {
  if (typeof reference !== 'string' || !reference.startsWith('$')) {
    throw new Error(`Expected a token reference, received ${JSON.stringify(reference)}`);
  }

  const [tierName, group, ...path] = reference.slice(1).split('.');
  if (!group || path.length === 0) {
    throw new Error(`Invalid token reference: ${reference}`);
  }
  const tier = tierName === 'primitives' ? 'primitive' : tierName;
  const tokenPath = path.join('.');
  let token;
  if (tier === 'primitive') token = primitiveTokens.find((item) => item.group === group && item.name === tokenPath);
  if (tier === 'semantic') token = semanticTokens.find((item) => item.group === group && item.name === tokenPath);
  if (tier === 'component') token = componentTokens.find((item) => item.group === group && item.name === tokenPath);
  if (tier === 'domain') token = domainTokens.find((item) => item.group === group && item.name === tokenPath);
  if (!token) throw new Error(`Unknown token reference: ${reference}`);

  if (tier === 'primitive') return `var(${tokenVariable('primitive', group, token.name)})`;
  return `var(${tokenVariable(tier, group, token.name)})`;
}

const densityPresets = source.densityPresets || {};
const shellThemes = source.shellThemes || {};

function resolveVarTarget(target) {
  const [tierName, group, ...path] = target.split('.');
  const tier = tierName === 'primitives' ? 'primitive' : tierName;
  return tokenVariable(tier, group, path.join('.'));
}

function validateReferences() {
  for (const token of semanticTokens) {
    const values = token.group === 'colors'
      ? themeNames.map((theme) => {
        const reference = token.value.themes?.[theme];
        if (!reference) throw new Error(`Missing ${theme} value for semantic color ${token.name}`);
        return reference;
      })
      : [token.value];
    for (const value of values) {
      if (!value.startsWith('$primitives.')) {
        throw new Error(`Semantic token ${token.name} must reference a primitive token`);
      }
      resolveReference(value);
    }
  }
  for (const [tier, tokens] of [['component', componentTokens], ['domain', domainTokens]]) {
    for (const token of tokens) {
      if (!token.value.startsWith('$semantic.')) {
        throw new Error(`${tier} token ${token.name} must reference a semantic token`);
      }
      resolveReference(token.value);
    }
  }
  for (const reference of Object.values(source.legacy)) resolveReference(reference);
  for (const [densityName, overrides] of Object.entries(densityPresets)) {
    for (const [target, reference] of Object.entries(overrides)) {
      if (typeof reference !== 'string' || !reference.startsWith('$primitives.')) {
        throw new Error(`Density preset "${densityName}" target "${target}" must reference a $primitives.* token`);
      }
      resolveReference(reference);
    }
  }
  for (const [shellName, shellConfig] of Object.entries(shellThemes)) {
    for (const [target, reference] of Object.entries(shellConfig.tokens || {})) {
      if (typeof reference !== 'string' || !reference.startsWith('$primitives.')) {
        throw new Error(`Shell theme "${shellName}" target "${target}" must reference a $primitives.* token`);
      }
      resolveReference(reference);
    }
  }
}

validateReferences();

const allTokenVariables = [
  ...primitiveTokens.map((token) => tokenVariable('primitive', token.group, token.name)),
  ...semanticTokens.map((token) => tokenVariable('semantic', token.group, token.name)),
  ...componentTokens.map((token) => tokenVariable('component', token.group, token.name)),
  ...domainTokens.map((token) => tokenVariable('domain', token.group, token.name)),
  ...Object.keys(source.breakpoints).map((name) => `--breakpoint-${name}`),
  ...Object.keys(source.legacy),
];
const duplicateVariables = allTokenVariables.filter((name, index) => allTokenVariables.indexOf(name) !== index);
if (duplicateVariables.length > 0) {
  throw new Error(`Token names must generate unique CSS custom properties: ${[...new Set(duplicateVariables)].join(', ')}`);
}

const rootProperties = [];
for (const token of primitiveTokens) {
  rootProperties.push([tokenVariable('primitive', token.group, token.name), token.value]);
}
for (const token of semanticTokens) {
  const variable = tokenVariable('semantic', token.group, token.name);
  const value = token.group === 'colors'
    ? resolveReference(token.value.themes.light)
    : resolveReference(token.value);
  rootProperties.push([variable, value]);
}
for (const token of [...componentTokens, ...domainTokens]) {
  const tier = componentTokens.includes(token) ? 'component' : 'domain';
  rootProperties.push([tokenVariable(tier, token.group, token.name), resolveReference(token.value)]);
}
for (const [name, reference] of Object.entries(source.legacy)) {
  rootProperties.push([name, resolveReference(reference)]);
}

const darkProperties = semanticTokens
  .filter((token) => token.group === 'colors')
  .map((token) => [
    tokenVariable('semantic', token.group, token.name),
    resolveReference(token.value.themes.dark),
  ]);
const presetProperties = themeNames.flatMap((theme) => [
  `[data-theme="${theme}"] {`,
  `  color-scheme: ${source.themePresets[theme].colorScheme};`,
  ...semanticTokens
    .filter((token) => token.group === 'colors')
    .map((token) => `  ${tokenVariable('semantic', token.group, token.name)}: ${resolveReference(token.value.themes[theme])};`),
  '}',
  '',
]);
const themeProperties = [];
const themeGroups = {
  colors: 'color',
  'font-family': 'font',
  'font-size': 'text',
  'font-weight': 'font-weight',
  'line-height': 'leading',
  'letter-spacing': 'tracking',
  spacing: 'spacing',
  radius: 'radius',
  radii: 'radius',
  shadow: 'shadow',
  shadows: 'shadow',
  easing: 'ease',
  sizes: 'spacing',
  blur: 'blur',
  effects: 'blur',
};

function utilityPrefix(group, name) {
  if (group === 'typography') {
    const property = name.split('.').at(-1);
    if (property === 'variant') return undefined;
    return {
      family: 'font',
      size: 'text',
      weight: 'font-weight',
      'line-height': 'leading',
      'letter-spacing': 'tracking',
    }[property];
  }
  if (group === 'motion') {
    return name.startsWith('easing.') ? 'ease' : undefined;
  }
  return themeGroups[group];
}

function addThemeProperty(name, value) {
  themeProperties.push([name, value]);
}

for (const token of semanticTokens) {
  const prefix = utilityPrefix(token.group, token.name);
  if (!prefix) continue;
  const utilityName = `--${prefix}-${kebab(token.name)}`;
  addThemeProperty(utilityName, `var(${tokenVariable('semantic', token.group, token.name)})`);
}
for (const token of [...componentTokens, ...domainTokens]) {
  const tier = componentTokens.includes(token) ? 'component' : 'domain';
  const prefix = utilityPrefix(token.group, token.name);
  if (!prefix) continue;
  addThemeProperty(
    `--${prefix}-${tier}-${kebab(token.name)}`,
    `var(${tokenVariable(tier, token.group, token.name)})`,
  );
}
for (const [name, reference] of Object.entries(source.legacy)) {
  const prefix = name.slice(0, name.indexOf('-', 2));
  if (['--color', '--font', '--shadow', '--radius'].includes(prefix)) {
    addThemeProperty(name, resolveReference(reference));
  }
}
const breakpointTheme = Object.entries(source.breakpoints)
  .map(([name, value]) => `  --breakpoint-${name}: ${value};`);

const customUtilityProperties = {
  'border-width': 'border-width',
  borders: 'border-width',
  opacity: 'opacity',
  'z-index': 'z-index',
  'font-variant-numeric': 'font-variant-numeric',
};
const customUtilities = [];
function addCustomUtilities(tokens, tier) {
  for (const token of tokens) {
    let utilityPrefix;
    let property = customUtilityProperties[token.group];
    if (token.group === 'typography' && token.name.endsWith('.variant')) {
      utilityPrefix = 'font-variant';
      property = 'font-variant-numeric';
    } else if (token.group === 'duration') {
      utilityPrefix = 'duration';
      property = 'transition-duration';
    } else if (token.group === 'motion' && token.name.startsWith('duration.')) {
      utilityPrefix = 'duration';
      property = 'transition-duration';
    } else if (token.group === 'effects' && token.name.startsWith('backdrop-blur')) {
      utilityPrefix = 'backdrop-blur';
      property = 'backdrop-filter';
    } else if (property) {
      utilityPrefix = token.group === 'borders' || token.group === 'border-width'
        ? 'border-width'
        : token.group === 'font-variant-numeric'
          ? 'font-variant'
          : token.group;
    }
    if (!utilityPrefix || !property) continue;

    const variable = tokenVariable(tier, token.group, token.name);
    const utilityName = `${utilityPrefix}-token-${tier}-${kebab(token.name)}`;
    customUtilities.push(`@utility ${utilityName} {`);
    if (property === 'backdrop-filter') {
      customUtilities.push(`  -webkit-backdrop-filter: blur(var(${variable}));`);
      customUtilities.push(`  backdrop-filter: blur(var(${variable}));`);
    } else {
      customUtilities.push(`  ${property}: var(${variable});`);
    }
    customUtilities.push('}', '');
  }
}
addCustomUtilities(semanticTokens, 'semantic');
addCustomUtilities(componentTokens, 'component');
addCustomUtilities(domainTokens, 'domain');
const densityProperties = Object.entries(densityPresets).flatMap(([densityName, overrides]) => [
  `[data-density="${densityName}"] {`,
  ...Object.entries(overrides).map(
    ([target, reference]) => `  ${resolveVarTarget(target)}: ${resolveReference(reference)};`,
  ),
  '}',
  '',
]);

const shellProperties = Object.entries(shellThemes).flatMap(([, shellConfig]) => {
  const lines = [`${shellConfig.selector} {`];
  if (shellConfig.colorScheme) {
    lines.push(`  color-scheme: ${shellConfig.colorScheme};`);
  }
  for (const [target, reference] of Object.entries(shellConfig.tokens || {})) {
    lines.push(`  ${resolveVarTarget(target)}: ${resolveReference(reference)};`);
  }
  lines.push('}', '');
  return lines;
});

const reducedMotionProperties = semanticTokens
  .filter((token) => token.group === 'motion' && token.name.startsWith('duration.'))
  .map((token) => `    ${tokenVariable('semantic', token.group, token.name)}: 0ms;`);
const css = [
  '/* Generated from src/design-system/tokens/tokens.json. Do not edit by hand. */',
  '/* Breakpoints are emitted as Tailwind v4 theme values because CSS variables cannot be used in media queries. */',
  ':root {',
  '  color-scheme: light;',
  ...rootProperties.map(([name, value]) => `  ${name}: ${value};`),
  '}',
  '',
  '@media (prefers-color-scheme: dark) {',
  '  :root:not([data-theme]) {',
  '    color-scheme: dark;',
  ...darkProperties.map(([name, value]) => `  ${name}: ${value};`),
  '  }',
  '}',
  '',
  ...presetProperties,
  ...densityProperties,
  ...shellProperties,
  '@theme {',
  ...breakpointTheme,
  '}',
  '',
  '@theme inline {',
  ...themeProperties.map(([name, value]) => `  ${name}: ${value};`),
  '}',
  '',
  ...customUtilities,
  '@media (prefers-reduced-motion: reduce) {',
  '  :root {',
  ...reducedMotionProperties,
  '  }',
  '}',
  '',
].join('\n');

const tokenNames = [
  ...primitiveTokens.map((token) => tokenVariable('primitive', token.group, token.name)),
  ...semanticTokens.map((token) => tokenVariable('semantic', token.group, token.name)),
  ...componentTokens.map((token) => tokenVariable('component', token.group, token.name)),
  ...domainTokens.map((token) => tokenVariable('domain', token.group, token.name)),
  ...Object.keys(source.breakpoints).map((name) => `--breakpoint-${name}`),
  ...Object.keys(source.legacy),
];
const types = [
  '// Generated from src/design-system/tokens/tokens.json. Do not edit by hand.',
  `export const tokenNames = ${JSON.stringify([...new Set(tokenNames)], null, 2)} as const;`,
  'export type TokenName = (typeof tokenNames)[number];',
  `export const themePresets = ${JSON.stringify(themeNames, null, 2)} as const;`,
  'export type ThemePreset = (typeof themePresets)[number];',
  `export const breakpoints = ${JSON.stringify(source.breakpoints, null, 2)} as const;`,
  'export type BreakpointName = keyof typeof breakpoints;',
  '',
].join('\n');

function writeOrCheck(path, content) {
  let current;
  try {
    current = readFileSync(path, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  if (checkOnly) {
    if (current !== content) throw new Error(`${path} is out of date; run npm run tokens:generate`);
    return;
  }
  writeFileSync(path, content);
}

try {
  writeOrCheck(cssPath, css);
  writeOrCheck(typesPath, types);
  console.log(checkOnly ? 'Design tokens are up to date.' : 'Generated design token CSS and TypeScript.');
  console.log(
    `Token counts — primitives: ${primitiveTokens.length}, semantic: ${semanticTokens.length}, ` +
    `components: ${componentTokens.length}, domains: ${domainTokens.length}, ` +
    `breakpoints: ${Object.keys(source.breakpoints).length}, legacy aliases: ${Object.keys(source.legacy).length}`,
  );
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
