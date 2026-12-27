import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import {
  buildUpdateServicePayload,
  filterBlueprintSchemaForCapabilities,
  resolvePriceUnitLabel,
  resolveServiceTypeLabel,
  stripIncompatibleServiceAttributes,
} from '../../src/constants/serviceCatalog.ts';
import { queryKeys } from '../../src/hooks/queryKeys.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');
const SRC_DIR = path.join(ROOT_DIR, 'src');

function loadTsWithAliases<T>(filePath: string): T {
  const localRequire = createRequire(filePath);
  const cache = new Map<string, unknown>();

  function resolveTarget(specifier: string, fromDir: string): string | null {
    const base = specifier.startsWith('@/')
      ? path.join(SRC_DIR, specifier.slice(2))
      : specifier.startsWith('./') || specifier.startsWith('../')
        ? path.resolve(fromDir, specifier)
        : null;
    if (!base) return null;
    for (const candidate of [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')]) {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
    }
    return null;
  }

  function compile(absPath: string): unknown {
    if (cache.has(absPath)) return cache.get(absPath);
    const source = fs.readFileSync(absPath, 'utf8');
    const output = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
      fileName: absPath,
    }).outputText;
    const mod = { exports: {} as Record<string, unknown> };
    cache.set(absPath, mod.exports);
    const fn = new Function('require', 'module', 'exports', output);
    fn(
      (spec: string) => {
        const target = resolveTarget(spec, path.dirname(absPath));
        return target ? compile(target) : localRequire(spec);
      },
      mod,
      mod.exports,
    );
    cache.set(absPath, mod.exports);
    return mod.exports;
  }

  return compile(filePath) as T;
}

const { parseServicePrice, serviceSellingCurrencies, defaultServiceSellingCurrency } = loadTsWithAliases<{
  parseServicePrice: (value: string, currency: string) => number | null;
  serviceSellingCurrencies:(rows:unknown)=>string[];
  defaultServiceSellingCurrency:(business:{currency?:string;country?:string;regionCode?:string},rows:unknown)=>string;
}>(path.join(SRC_DIR, 'features/vendor/servicePrice.ts'));

test('services page removes hardcoded CATEGORY_FACILITIES_MAP and uses shared useServiceCatalog', () => {
  const servicesSource = fs.readFileSync(
    path.join(ROOT_DIR, 'src/app/(vendor)/vendor/businesses/[id]/services/page.tsx'),
    'utf8',
  );
  assert.doesNotMatch(servicesSource, /CATEGORY_FACILITIES_MAP/);
  assert.match(servicesSource, /useServiceCatalog/);
  assert.match(servicesSource, /Retry catalog/);
  assert.match(servicesSource, /serviceTypeLocked/);
  assert.doesNotMatch(servicesSource, /serviceTypeOptions\[0\]\?\.value\s*\|\|\s*'room'/);
});

test('master cache invalidation clears regional service types and service catalog queries', () => {
  const configSource = fs.readFileSync(
    path.join(ROOT_DIR, 'src/features/admin/master/masterEntities.config.ts'),
    'utf8',
  );
  assert.match(configSource, /\['local',\s*'services',\s*'types'\]/);
  assert.match(configSource, /\['local',\s*'services',\s*'catalog'\]/);
  assert.deepEqual(
    queryKeys.local.serviceCatalog('hotel', 'activity', 'IN'),
    ['local', 'services', 'catalog', 'hotel', 'activity', 'IN'],
  );
});

test('service price parser converts INR 1375.50 to exact minor units 137550', () => {
  assert.equal(parseServicePrice('1375.50', 'INR'), 137550);
  assert.equal(parseServicePrice('0', 'INR'), 0);
  assert.equal(parseServicePrice('1375.501', 'INR'), null);
});

test('stripIncompatibleServiceAttributes and filterBlueprintSchemaForCapabilities isolate activity and quote-only fields', () => {
  const activityCaps = {
    supportsUnitInventory: false,
    supportsTimeSlots: true,
    supportsCapacity: true,
    usesDateRange: false,
    isQuoteOnly: false,
  };
  const strippedActivity = stripIncompatibleServiceAttributes(
    { totalUnits: 5, checkInTime: '14:00', bedType: 'King', durationHours: 3, facilities: ['Guide'] },
    activityCaps,
  );
  assert.deepEqual(strippedActivity, { durationHours: 3, facilities: ['Guide'] });

  const quoteCaps = {
    supportsUnitInventory: false,
    supportsTimeSlots: false,
    supportsCapacity: false,
    usesDateRange: false,
    isQuoteOnly: true,
  };
  const filteredSchema = filterBlueprintSchemaForCapabilities(
    {
      fields: [
        { key: 'totalUnits' },
        { key: 'checkInWindow' },
        { key: 'maxCapacity' },
        { key: 'turnaroundDays' },
        { key: 'deliverableCount' },
      ],
    },
    quoteCaps,
  );
  assert.deepEqual(
    filteredSchema.fields.map((f) => f.key),
    ['turnaroundDays', 'deliverableCount'],
  );
});

test('buildUpdateServicePayload strips stale room data on type switch and protects draft/pending status', () => {
  const switchedToActivity = buildUpdateServicePayload({
    serviceName: 'Kayak Tour',
    serviceType: 'activity',
    originalServiceType: 'room',
    basePriceMinor: 137550,
    priceUnit: 'per person',
    description: 'Two hour sunset paddle',
    maxCapacity: 8,
    totalInventory: 6,
    facilities: ['Safety Gear'],
    blueprintAttributes: {
      totalUnits: 6,
      checkInTime: '14:00',
      bedType: 'King',
      durationHours: 2,
    },
    capabilities: {
      supportsUnitInventory: false,
      supportsTimeSlots: true,
      supportsCapacity: true,
      usesDateRange: false,
      isQuoteOnly: false,
    },
    currentStatus: 'pending_review',
    requestedAvailable: true,
  });

  assert.equal(switchedToActivity.serviceType, 'activity');
  assert.equal(switchedToActivity.basePriceMinor, 137550);
  assert.equal(switchedToActivity.totalInventory, 1);
  assert.equal('status' in switchedToActivity, false);
  assert.equal('isAvailable' in switchedToActivity, false);
  assert.deepEqual(switchedToActivity.attributes, {
    durationHours: 2,
    facilities: ['Safety Gear'],
  });
});

test('label resolvers reflect admin renames while keeping saved keys intact', () => {
  const catalog = {
    serviceTypes: [{ slug: 'room', label: 'Suite / Villa' }],
    priceUnits: [{ slug: 'per_night', value: 'per night', label: 'Per Nightly Stay' }],
  };
  assert.equal(resolveServiceTypeLabel('room', catalog), 'Suite / Villa');
  assert.equal(resolvePriceUnitLabel('per night', catalog), 'Per Nightly Stay');
  assert.equal(resolveServiceTypeLabel('mystery_legacy', catalog), 'mystery legacy');
});

test('WAK-VENDOR-FX-001 listing currency drives exact pricing across catalog currencies, never viewer locale',()=>{
  const catalog=[{iso2:'IN',name:'India',currency:'INR'},{iso2:'US',name:'United States',currency:'USD'},{iso2:'VN',name:'Vietnam',currency:'VND'},{iso2:'KW',name:'Kuwait',currency:'KWD'},{currency:'EUR',isActive:false}];
  assert.deepEqual(serviceSellingCurrencies(catalog),['INR','KWD','USD','VND']);
  assert.equal(defaultServiceSellingCurrency({currency:'USD',country:'India'},catalog),'USD');
  assert.equal(defaultServiceSellingCurrency({country:'Vietnam'},catalog),'VND');
  assert.equal(defaultServiceSellingCurrency({regionCode:'SEA'},catalog),'');
  assert.equal(defaultServiceSellingCurrency({country:'India'},[]),'');
  assert.equal(parseServicePrice('125.25','USD'),12525);
  assert.equal(parseServicePrice('1375','VND'),1375);
  assert.equal(parseServicePrice('1375.1','VND'),null);
  assert.equal(parseServicePrice('1.234','KWD'),1234);
  assert.equal(parseServicePrice('1.2345','KWD'),null);
  assert.equal(parseServicePrice('5',''),null);
});
test('WAK-VENDOR-SVC-005 room editor uses only the authoritative sellable inventory field',()=>{
  const room={supportsUnitInventory:true,supportsTimeSlots:false,supportsCapacity:true,usesDateRange:true,isQuoteOnly:false};
  assert.deepEqual(filterBlueprintSchemaForCapabilities({fields:[{key:'totalUnits'},{key:'checkInTime'},{key:'bedType'}]},room).fields.map(field=>field.key),['checkInTime','bedType']);
});
