import test from 'node:test';
import assert from 'node:assert/strict';
import { reviewPlannerBookingLink, verifiedPlannerLinkPlan, verifiedPlannerLinkResult } from '../../src/lib/plannerLinkReview.ts';
import type { ITravelPlan, IItineraryActivity } from '../../src/types/travelPlan.types.ts';

const date='2026-12-24';
const booking={_id:'book',id:'book',date,time:'10:00',from:'A',to:'B',status:'confirmed',currency:'USD',cost:100};
const linked={_id:'protected',id:'protected',activity:'Other train',time:'09:00',category:'transit',linkedBookingType:'transport',linkedBookingId:'rail',linkedBookingStatus:'confirmed',currency:'JPY',cost:1200,notes:'Keep notes'} as const;
const manual={_id:'manual',id:'manual',activity:'Unrelated',time:'08:00',category:'activity',currency:'USD',cost:19.99};
const linkItem:IItineraryActivity={activity:'Flight A → B',time:'10:00',category:'transit',linkedBookingType:'flight',linkedBookingId:'book',location:'B',linkedBookingStatus:'confirmed'};
const wrap=(activities:unknown[], dayExtra:Record<string,unknown>={}, bookingExtra:Record<string,unknown>={})=>({status:'success',data:{_id:'plan',id:'plan',tripId:'trip',itinerary:[{_id:'day',id:'day',date,activities,...dayExtra}],flightDetails:[{...booking,...bookingExtra}],transportDetails:[],accommodationDetails:[]}});
const current=(value:unknown)=>verifiedPlannerLinkPlan(value,'trip')!;
const review=(seen:ITravelPlan,fresh:ITravelPlan)=>reviewPlannerBookingLink(seen,fresh,'flight','book',date);

test('WAK-PLAN-BOOK-001 current manual-only or mixed target is unsafe to full-PATCH; protected exact rows and empty target remain eligible',()=>{
  const empty=current(wrap([]));
  assert.equal(review(empty,current(wrap([manual]))).kind,'unavailable');
  assert.equal(review(empty,current(wrap([linked,manual]))).kind,'unavailable');
  assert.equal(review(empty,current(wrap([],{morningActivity:'Legacy row'}))).kind,'unavailable');
  for(const item of [{...linked,_id:undefined},{...linked,notes:''},{...linked,location:' trailing '},{...linked,linkedBookingStatus:'UNKNOWN'},{...linked,currency:undefined},{...linked,cost:1200.5},{...linked,secretLegacyField:true}]){
    assert.equal(review(empty,current(wrap([item]))).kind,'unavailable');
  }
  assert.deepEqual(review(empty,current(wrap([linked]))),{kind:'append',date,dayId:'day',previous:[linked],dayNumber:2});
  assert.equal(review(empty,empty).kind,'append');
  assert.equal(review(empty,current(wrap([],{id:'new',_id:'new'}))).kind,'unavailable');
  assert.equal(review(empty,current(wrap([],{},{status:'cancelled'}))).kind,'unavailable');
  assert.equal(review(empty,current(wrap([],{},{cost:99}))).kind,'unavailable');
});
test('WAK-PLAN-BOOK-001 malformed, duplicate, mismatched scope or unknown activity ID makes plan unavailable',()=>{
  assert.equal(verifiedPlannerLinkPlan(wrap([]),'other'),null);
  assert.equal(current({...wrap([]),success:false}),null);
  assert.equal(current({...wrap([]),success:null}),null);
  assert.equal(current({...wrap([]),status:'error',success:true}),null);
  assert.ok(current({success:true,data:wrap([]).data}));
  assert.equal(current(wrap([{...linked,_id:'wrong'}])),null);
  assert.equal(current(wrap([{...manual,id:undefined,_id:undefined}])),null);
  assert.equal(current(wrap([{...linked,linkedBookingId:undefined}])),null);
  assert.equal(current(wrap([{...linked,linkedBookingType:['transport']}])),null);
  assert.equal(current(wrap([linked,{...linked,_id:'duplicate',id:'duplicate'}])),null);
});
test('WAK-PLAN-BOOK-001 exact linked row ID and all previous protected fields must survive ACK and readback',()=>{
  const fresh=current(wrap([linked]));
  const result=review(fresh,fresh);
  assert.equal(result.kind,'append');
  if(result.kind!=='append')throw Error('test review unavailable');
  const newRow={...linkItem,_id:'created',id:'created'};
  assert.deepEqual(verifiedPlannerLinkResult(current(wrap([linked,newRow])),result,'flight','book',linkItem),{activityId:'created',dayId:'day'});
  assert.equal(verifiedPlannerLinkResult(current(wrap([newRow])),result,'flight','book',linkItem),null);
  assert.equal(verifiedPlannerLinkResult(current(wrap([{...linked,cost:99},newRow])),result,'flight','book',linkItem),null);
  assert.equal(verifiedPlannerLinkResult(current(wrap([linked,{...newRow,time:'11:00'}])),result,'flight','book',linkItem),null);
  assert.equal(verifiedPlannerLinkResult(current(wrap([linked,{...newRow,cost:100,currency:'USD'}])),result,'flight','book',linkItem),null);
  assert.deepEqual(review(fresh,current(wrap([linked,newRow]))),{kind:'existing',date,activityId:'created'});
});
