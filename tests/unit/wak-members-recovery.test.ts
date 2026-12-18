import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

test('WAK-40 reads the API userName and preserves legacy nested and anonymous names', () => {
  const src = fs.readFileSync('src/app/(traveler)/trips/[id]/TripDetailsClient.tsx', 'utf8');
  const expr = src.match(/\{(req\.userName[^{}]+)\}/)?.[1];
  assert.ok(expr);
  const label = new Function('req', 'return ' + expr);
  assert.equal(label({userName: ' Pat '}), 'Pat');
  assert.equal(label({userName: ' ',user:{displayName:'Jamie'}}), 'Jamie');
  assert.equal(label({user:{name:'Sam'}}), 'Sam');
  assert.equal(label({userId:'private-id'}), 'Traveler');
});

test('WAK-22 only active trip hooks can refresh on focus and never carry the previous trip list', () => {
  for (const [file, hook] of [['useTrips','useTripMembers'],['useJoinRequests','usePendingJoinRequests']] as const) {
    const src = fs.readFileSync('src/hooks/' + file + '.ts','utf8');
    const start = src.indexOf('export function ' + hook + '(');
    const body = src.slice(start, src.indexOf('\n}',start)+2).replace('export ', '');
    const run = new Function('useQuery','queryKeys',ts.transpileModule(body, {compilerOptions: { target: ts.ScriptTarget.ES2022 }}).outputText+';return '+hook)(
      (options: unknown) => options, {trips:{members: String, joinRequests: String}});
    const result = run('trip');
    assert.equal(result.refetchOnWindowFocus,true);
    assert.equal(result.placeholderData,undefined);
    assert.equal(run('').enabled,false);
  }
});
