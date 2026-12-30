import {test} from 'node:test';
import assert from 'node:assert/strict';
import {travelSearchPresentation as present} from '../../src/lib/travelSearchPresentation.ts';
const state={term:'Goa',needsTerm:false,loading:false,result:null};
test('initial, normalized whitespace, short and loading are distinct',()=>{
 assert.equal(present({...state,term:'  ',needsTerm:true}),'initial');
 assert.equal(present({...state,term:'G',needsTerm:true}),'short');
 assert.equal(present({...state,loading:true}),'loading');
});
test('only verified empty pages get the empty presentation',()=>{
 const group={kind:'trips' as const,hits:[],page:1,hasNext:true};
 assert.equal(present({...state,result:{groups:[group]}}),'empty');
 assert.equal(present({...state,result:{groups:[{...group,notice:'This source could not be verified. Retry search.'}]}}),'results');
 assert.equal(present({...state,result:{groups:[{...group,hits:[{kind:'trip',id:'t1',title:'Goa',detail:''}]}]}}),'results');
});
test('failed and denied responses cannot display a verified empty state',()=>{
 assert.equal(present(state),'error');
 assert.equal(present({...state,result:{groups:[],denied:true}}),'denied');
 assert.equal(present({...state,result:{groups:[]}}),'results');
});
