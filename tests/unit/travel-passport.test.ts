import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getPassportTrip, passportPageAfter, resolvePassportPreset } from '../../src/app/(traveler)/trips/[id]/story/passportModel.ts';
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
    completed:true,stops:['First','First','Later'],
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
  assert.match(story,/getPassportTrip\(tripId, tripError \|\| tripPlaceholder/);
  assert.match(story,/!isAuthenticated/);
  assert.match(passport,/shouldApplySeasonalTheme/);
  assert.match(passport,/seasonalDisabled: !seasonalEnabled/);
  assert.match(passport,/userWallpaperActive: customWallpaper/);
  assert.match(passport,/ArrowLeft/);
  assert.match(passport,/aria-live="polite"/);
  assert.doesNotMatch(passport,/navigator\.share|download=|<img/);
  assert.match(css,/prefers-reduced-motion:reduce/);
  assert.match(css,/max-width: 640px/);
});
