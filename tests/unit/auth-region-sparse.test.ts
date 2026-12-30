import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const sourceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src');
const originalWindow = globalThis.window;
const originalDocument = globalThis.document;
const originalFetch = globalThis.fetch;

function setup() {
  const storage = new Map<string, string>([
    ['wakeru_active_region_code_v1','IN'],['wakeru_active_language_v1','en'],
    ['wakeru_active_currency_v1','INR'],['wakeru_active_timezone_v1','Asia/Kolkata'],
  ]);
  const cookie = new Map([['wakeru_region_code','IN']]);
  Object.defineProperty(globalThis,'window',{configurable:true,value:{
    location:{origin:'http://127.0.0.1:39999'},
    localStorage:{getItem:(key:string)=>storage.get(key)??null,setItem:(key:string,value:string)=>storage.set(key,value)},
  }});
  Object.defineProperty(globalThis,'document',{configurable:true,value:{
    get cookie(){return Array.from(cookie,([key,value])=>key+'='+value).join('; ');},
    set cookie(value:string){const [key,...parts]=value.split(';')[0].split('='); cookie.set(key,parts.join('='));},
  }});
  const modules = new Map<string, unknown>();
  function load<T>(relative: string): T {
    const absolute = path.join(sourceRoot,relative);
    if(modules.has(absolute)) return modules.get(absolute) as T;
    const code=ts.transpileModule(fs.readFileSync(absolute,'utf8'),{compilerOptions:{
      module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true,
    }}).outputText;
    const mod={exports:{}}; modules.set(absolute,mod.exports);
    const customRequire=(name:string)=>name.startsWith('@/')?load(name.slice(2)+'.ts'):createRequire(absolute)(name);
    new Function('exports','require','module',code)(mod.exports,customRequire,mod);
    modules.set(absolute,mod.exports);
    return mod.exports as T;
  }
  const api=load<typeof import('../../src/api/client.ts')>('api/client.ts');
  const scope=load<typeof import('../../src/lib/queryScope.ts')>('lib/queryScope.ts');
  const store=load<typeof import('../../src/stores/region.store.ts')>('stores/region.store.ts').useRegionStore;
  const region=load<typeof import('../../src/features/auth/authRegion.ts')>('features/auth/authRegion.ts');
  store.getState().rehydrate();
  const changed: string[]=[];
  api.subscribeRegionChange(code=>{changed.push(code);scope.setActiveQueryRegion(code);});
  return {api,scope,store,region,storage,cookie,changed};
}
test.afterEach(()=>{
  Object.defineProperty(globalThis,'window',{configurable:true,value:originalWindow});
  Object.defineProperty(globalThis,'document',{configurable:true,value:originalDocument});
  globalThis.fetch=originalFetch;
});

for(const serverRegion of ['US','EU','SEA'] as const) {
  test(`sparse authenticated ${serverRegion} profile synchronizes real region store, cookie, query scope, API header`, async()=>{
    const {api,scope,store,region,storage,cookie,changed}=setup();
    assert.equal(store.getState().regionCode,'IN');
    assert.equal(region.applyAuthenticatedRegion('account',serverRegion),serverRegion);
    assert.equal(store.getState().regionCode,serverRegion);
    assert.equal(api.getRegionCode(),serverRegion);
    assert.equal(cookie.get('wakeru_region_code'),serverRegion);
    assert.equal(storage.get('wakeru_active_region_code_v1'),serverRegion);
    assert.deepEqual(scope.getActiveQueryScope(),{userId:'account',region:serverRegion});
    assert.deepEqual(changed,[serverRegion]);
    // Real client construction, no network or preference writes.
    let requestedRegion:string|null=null;
    globalThis.fetch=(async (_input,init)=>{
      requestedRegion=new Headers(init?.headers).get('X-Region-Code');
      return Response.json({success:true,data:{}});
    }) as typeof fetch;
    await api.apiClient.get('/users/preferences');
    assert.equal(requestedRegion,serverRegion);
  });
}

test('canonical auth region keeps explicit independent formatting preferences; delayed prefs cannot replace server region',()=>{
  const {api,scope,store,region,storage,changed}=setup();
  region.applyAuthenticatedRegion('account','US',{defaultCurrency:'CAD',language:'fr',timezone:'America/New_York'});
  assert.equal(store.getState().regionCode,'US');
  assert.equal(store.getState().currency,'CAD');
  assert.equal(store.getState().language,'fr');
  assert.equal(store.getState().timezone,'America/New_York');
  const revision=scope.getActiveQueryScopeRevision();
  region.hydrateNonAuthorityRegionalPreferences({regionCode:'SEA',defaultCurrency:'EUR',language:'en',timezone:'Europe/Paris'});
  assert.equal(store.getState().regionCode,'US');
  assert.equal(api.getRegionCode(),'US');
  assert.equal(storage.get('wakeru_active_region_code_v1'),'US');
  assert.equal(store.getState().currency,'EUR');
  assert.equal(store.getState().timezone,'Europe/Paris');
  assert.equal(scope.getActiveQueryScopeRevision(),revision);
  assert.deepEqual(changed,['US']);
});

test('missing or invalid auth region never writes new region or infers one from preferences',()=>{
  const {api,scope,store,region,storage,changed}=setup();
  assert.equal(region.applyAuthenticatedRegion('account',undefined),undefined);
  assert.deepEqual(scope.getActiveQueryScope(),{userId:'account',region:'IN'});
  assert.equal(region.applyAuthenticatedRegion('account','ZZ',{defaultCurrency:'USD'}),undefined);
  assert.deepEqual(scope.getActiveQueryScope(),{userId:'account',region:'UNVERIFIED'});
  // Preserve existing malformed-region query-scope mismatch; don't let
  // an arbitrary string or normalization choose a new workspace region.
  assert.equal(region.applyAuthenticatedRegion('account',' us '),undefined);
  assert.deepEqual(scope.getActiveQueryScope(),{userId:'account',region:'UNVERIFIED'});
  assert.equal(store.getState().regionCode,'IN');
  assert.equal(api.getRegionCode(),'IN');
  assert.equal(storage.get('wakeru_active_region_code_v1'),'IN');
  assert.deepEqual(changed,[]);
});

test('explicit region and account changes invalidate captured deferred preference scope',()=>{
  const {scope,store,region,changed}=setup();
  region.applyAuthenticatedRegion('first','US');
  const previous=scope.getActiveQueryScopeRevision();
  store.getState().setRegionCode('EU');
  assert.equal(store.getState().regionCode,'EU');
  assert.equal(store.getState().currency,'EUR');
  assert.notEqual(scope.getActiveQueryScopeRevision(),previous);
  assert.deepEqual(changed,['US','EU']);
  const next=scope.getActiveQueryScopeRevision();
  region.applyAuthenticatedRegion('second','EU');
  assert.notEqual(scope.getActiveQueryScopeRevision(),next);
  assert.deepEqual(scope.getActiveQueryScope(),{userId:'second',region:'EU'});
});
