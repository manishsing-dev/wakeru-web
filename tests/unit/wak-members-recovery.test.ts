import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import { joinRequesterName } from '../../src/lib/joinRequester.ts';

test('WAK-40 reads the API userName and preserves legacy nested and anonymous names', () => {
  const trip = fs.readFileSync('src/app/(traveler)/trips/[id]/TripDetailsClient.tsx', 'utf8');
  const inbox = fs.readFileSync('src/app/(traveler)/invitations/InvitationsClient.tsx', 'utf8');
  assert.match(trip,/joinRequesterName\(req\)/);
  assert.match(inbox,/joinRequesterName\(req\)/);
  assert.equal(joinRequesterName({userName: ' Pat '}), 'Pat');
  assert.equal(joinRequesterName({userName:' ',user:{displayName:'Jamie'}}), 'Jamie');
  assert.equal(joinRequesterName({user:{name:'Sam'}}), 'Sam');
  assert.equal(joinRequesterName({user:{...{email:'private@example.test'}}} as Parameters<typeof joinRequesterName>[0]), 'Requester name unavailable');
});

test('WAK-22 only active trip hooks can refresh on focus and never carry the previous trip list', () => {
  const src = fs.readFileSync('src/hooks/useTrips.ts','utf8');
  const start=src.indexOf('export function useTripMembers(');
  const body=src.slice(start,src.indexOf('\n}',start)+2).replace('export ','');
  const run=new Function('useQuery','queryKeys',ts.transpileModule(body,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText+';return useTripMembers')((options:unknown)=>options,{trips:{members:String}});
  const result=run('trip');assert.equal(result.refetchOnWindowFocus,true);assert.equal(result.placeholderData,undefined);assert.equal(run('').enabled,false);
  const join=fs.readFileSync('src/hooks/useJoinRequests.ts','utf8');
  const begin=join.indexOf('function useJoinRows(');
  const block=join.slice(begin,join.indexOf('\n}',begin)+2);
  let query:Record<string,unknown>={};
  const scope={userId:'owner',region:'IN',revision:2};
  const runJoin=new Function('useAuth','currentCollaborationScope','inboxId','useQuery','queryKeys','sameInboxScope',ts.transpileModule(block,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText+';return useJoinRows')(
    ()=>({isAuthenticated:true,isInitialized:true}),()=>scope,(id:string)=>id||null,(q:Record<string,unknown>)=>{query=q;return {isSuccess:false,isFetching:false,isLoading:false};},
    {trips:{joinRequests:(id:string)=>['trips','join-requests',id,scope],adminJoinRequests:()=>['admin-join-requests',scope]}},()=>true);
  runJoin('trip');assert.equal(query.refetchOnWindowFocus,true);assert.equal(query.placeholderData,undefined);
  assert.deepEqual(query.queryKey,['trips','join-requests','trip',scope,2]);
  runJoin('');assert.equal(query.enabled,false);runJoin('trip',false);assert.equal(query.enabled,false);
});

test('WAK-40 confirmed terminal request is removed from both scoped caches without touching another request', async () => {
  const src=fs.readFileSync('src/hooks/useJoinRequests.ts','utf8');
  const start=src.indexOf('export async function refreshResolvedJoinRequest(');
  const body=src.slice(start,src.indexOf('\n}',start)+2).replace('export ','');
  const scope={userId:'owner',region:'IN',revision:2};
  const run=new Function('queryKeys','currentCollaborationScope','sameInboxScope',ts.transpileModule(body,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText+
    ';return refreshResolvedJoinRequest')({trips:{
      adminJoinRequests:()=>['admin-join-requests','owner-scope'],
      joinRequests:(id:string)=>['trips','join-requests',id,'owner-scope'],
    }},()=>scope,()=>true);
  const other={_id:'other'},resolved={_id:'resolved'}, admin=[resolved,other], trip=[resolved,other];
  const caches:Record<string,Array<{_id:string}>>={
    'admin-join-requests,owner-scope,2':admin,'trips,join-requests,trip,owner-scope,2':trip,
    'trips,join-requests,another-trip,owner-scope,2':[resolved,other],
  };
  const events:string[]=[];
  const qc={
    async cancelQueries({queryKey}:{queryKey:string[]}){events.push('cancel:'+queryKey.join(','));},
    setQueryData(key:string[],fn:(rows:Array<{_id:string}>)=>Array<{_id:string}>){events.push('set:'+key.join(','));caches[key.join(',')]=fn(caches[key.join(',')]);},
    async invalidateQueries({queryKey}:{queryKey:string[]}){events.push('invalidate:'+queryKey.join(','));},
  };
  await run(qc,'trip','resolved');
  assert.deepEqual(caches['admin-join-requests,owner-scope,2'],[other]);
  assert.deepEqual(caches['trips,join-requests,trip,owner-scope,2'],[other]);
  assert.deepEqual(caches['trips,join-requests,another-trip,owner-scope,2'],[resolved,other]);
  assert.deepEqual(events.slice(0,3),['cancel:admin-join-requests,owner-scope,2','set:admin-join-requests,owner-scope,2','invalidate:admin-join-requests,owner-scope,2']);
});
