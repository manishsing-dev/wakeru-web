import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getPassportTrip, getAuthorizedPassportTrip, getClassicStorySlides, movePassportPosition, passportPageAfter, passportSwipeDirection, resolvePassportPreset } from '../../src/app/(traveler)/trips/[id]/story/passportModel.ts';
import type { ITrip } from '../../src/types/trip.types.ts';

test('WAK-STORY-001 passport only projects real same-trip data, strips finance and private URLs', () => {
  const trip = {
    _id:'current', title:'A holiday', destination:'Goa', startDate:'2026-12-21', endDate:'2026-12-24',
    status:'completed', totalSpentBase:5000, inviteCode:'private', coverImage:'https://private.example/image',
    members:[{displayName:'Private traveler',photoURL:'https://private.example/photo'}],
    stops:[{name:'Later',order:3,location:{lat:15, lng:73}},{name:'First',order:1,notes:'private note'},{name:'First',order:2}],
  } as unknown as ITrip;
  assert.equal(getPassportTrip('different',trip),null);
  assert.deepEqual(getPassportTrip('current',trip), {
    title:'A holiday',destination:'Goa',startDate:'2026-12-21',endDate:'2026-12-24',
    completed:true,stops:['First','First','Later'], plannedDays:4, recordedStopCount:3,
  });
  assert.equal(getPassportTrip('current',{...trip,status:'active'})?.completed,false);
  assert.deepEqual(getPassportTrip('current',{...trip,stops:[]})?.stops,[]);
});

test('WAK-STORY-001 only eligible seasonal configuration chooses winter; unknown and absent presets default', () => {
  assert.equal(resolvePassportPreset(true,'christmas'),'christmas');
  for (const [eligible,key] of [[false,'christmas'],[true,'default'],[true,'unknown'],[false,undefined]] as const) {
    assert.equal(resolvePassportPreset(eligible,key),'explorer');
  }
});

test('WAK-STORY-001 repeated buttons are bounded at cover and closing page', () => {
  let page = 0;
  for (let i=0;i<12;i++) page = passportPageAfter(page,1,3);
  assert.equal(page,2);
  for (let i=0;i<12;i++) page = passportPageAfter(page,-1,3);
  assert.equal(page,0);
});

test('WAK-STORY-001 wire private passport, shared theme, non-3D fallback and existing story', () => {
  const root = new URL('../../',import.meta.url);
  const storyPath = 'src/app/(traveler)/trips/[id]/story/';
  const story = readFileSync(new URL(storyPath+'TripStoryClient.tsx',root),'utf8');
  const passport = readFileSync(new URL(storyPath+'TravelPassport.tsx',root),'utf8');
  const css = readFileSync(new URL(storyPath+'TravelPassport.module.css',root),'utf8');
  const hooks = readFileSync(new URL('src/hooks/useTrips.ts',root),'utf8');
  const storyHook = hooks.slice(hooks.indexOf('export function useTripStory'),hooks.indexOf('export function useTripMembers'));
  assert.match(storyHook,/isAuthenticated && isInitialized/);
  assert.doesNotMatch(storyHook,/placeholderData/);
  assert.match(story,/Original Story/);
  assert.match(story,/usePrivateTripPassport/);
  const privateHook = readFileSync(new URL(storyPath+'usePrivateTripPassport.ts',root),'utf8');
  assert.match(privateHook,/response.success !== true/);
  assert.match(privateHook,/getAuthorizedPassportTrip/);
  assert.match(privateHook,/sameScope\(scope\)/);
  assert.match(privateHook,/!query.isFetching/);
  assert.doesNotMatch(privateHook,/placeholderData/);
  assert.match(story,/!auth.isAuthenticated/);
  assert.match(passport,/shouldApplySeasonalTheme/);
  assert.match(passport,/seasonalDisabled: !seasonalEnabled/);
  assert.match(passport,/style=\{\{ color: 'var\(--stage-ink\)', backgroundColor: '#162c25'/);
  assert.match(passport,/style=\{\{ color: '#172c24', backgroundColor: 'var\(--foil\)'/);
  assert.match(passport,/userWallpaperActive: customWallpaper/);
  assert.match(passport,/ArrowLeft/);
  assert.match(passport,/aria-live="polite"/);
  assert.doesNotMatch(passport,/navigator\.share|download=|<img/);
  assert.match(css,/prefers-reduced-motion:reduce/);
  assert.match(css,/max-width: 640px/);
});

test('WAK-STORY-001 invalid dates are not invented; swipe is deliberate and horizontal', () => {
  assert.equal(getPassportTrip('x', {_id:'x',startDate:'2026-12-40',endDate:'2026-12-31'} as ITrip)?.plannedDays, undefined);
  assert.equal(getPassportTrip('x', {_id:'x',startDate:'2026-12-31',endDate:'2026-12-11'} as ITrip)?.plannedDays, undefined);
  assert.equal(passportSwipeDirection(-80, 10), 1);
  assert.equal(passportSwipeDirection(80, 10), -1);
  assert.equal(passportSwipeDirection(40, 1), 0);
  assert.equal(passportSwipeDirection(80, 75), 0);
});

test('current membership is exact and cannot be bypassed by historical ownership, missing or conflicting member facts', () => {
  const trip: ITrip = {_id:'current',id:'current',title:'Fixture',createdBy:'me',ownerId:'me',startDate:'2026-12-21',endDate:'2026-12-24',status:'active',baseCurrency:'INR',totalSpentBase:0,createdAt:'2026-12-21',updatedAt:'2026-12-21',members:[{userId:'me',isActive:true,role:'owner',joinedAt:'2026-12-21'}],stops:[]};
  assert.ok(getAuthorizedPassportTrip('current','me',trip));
  assert.equal(getAuthorizedPassportTrip('other','me',trip),null);
  assert.equal(getAuthorizedPassportTrip('current','outsider',trip),null);
  assert.equal(getAuthorizedPassportTrip('current','me',{...trip,members:[]}),null);
  assert.equal(getAuthorizedPassportTrip('current','me',{...trip,members:[{...trip.members[0],isActive:false}]}),null);
  assert.equal(getAuthorizedPassportTrip('current','me',{...trip,members:[trip.members[0],{...trip.members[0],isActive:false}]}),null);
  assert.equal(getAuthorizedPassportTrip('current','me',{...trip,id:'other'}),null);
});

test('classic slides have no invented values, payment currency fallbacks or arbitrary URLs', () => {
  const slides = getClassicStorySlides({ title:'Synthetic recap', coverImage:'https://unsafe.test', stats:{ totalSpent:500 }, memberHighlights:[{displayName:'Traveler',photoURL:'https://unsafe.test'}]},'Fallback');
  assert.equal(slides.length,2);
  const serialized = JSON.stringify(slides);
  assert.doesNotMatch(serialized,/unsafe|500|Food|0km|Multi-day/);
  assert.deepEqual(getClassicStorySlides({stats:{totalSpent:100,baseCurrency:'USD',citiesVisited:0}},'Fallback')[1],{id:'stats',title:'By the Numbers',content:'Reported spending: USD 100 · Cities: 0'});
});


test('cinematic page turns stay bounded, serial, reversible and independent of private data',()=>{
  const cover={page:0,direction:1 as const,fromPage:null,serial:0};
  assert.equal(movePassportPosition(cover,-1),cover);
  assert.equal(movePassportPosition(cover,NaN),cover);
  const arrival=movePassportPosition(cover,1);assert.deepEqual(arrival,{page:1,direction:1,fromPage:0,serial:1});
  const numbers=movePassportPosition(arrival,3);assert.deepEqual(numbers,{page:3,direction:1,fromPage:1,serial:2});
  assert.deepEqual(movePassportPosition(numbers,1),{page:1,direction:-1,fromPage:3,serial:3});
  assert.equal(movePassportPosition(numbers,99).page,5);
  const css = readFileSync(new URL('../../src/app/(traveler)/trips/[id]/story/TravelPassport.module.css',import.meta.url),'utf8');
  assert.match(css,/transform-style:preserve-3d/);assert.match(css,/backface-visibility:hidden/);
  assert.match(css,/prefers-reduced-motion:reduce.*turnLeaf \{display:none/);
});
