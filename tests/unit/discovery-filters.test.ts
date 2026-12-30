import test from 'node:test';
import assert from 'node:assert/strict';
import { matchesDiscoveryCategory, matchesDiscoveryCity, matchesDiscoveryText, verifiedDiscoveryListing, discoveryRating, discoveryDistance } from '../../src/lib/discoveryFilters.ts';
import type { Business } from '../../src/types/local.types';
const business=(patch:Partial<Business>={})=>({id:'fixture',businessName:'Fixture Resort',city:'Goa',address:'Coastal road',category:'resort',description:'Beach retreat',verificationStatus:'verified',rating:4.8,latitude:15.3,longitude:74.1,...patch} as Business);
test('exact category families and destination match, never partial string guesses',()=>{
  assert.equal(matchesDiscoveryCategory(business(),'STAY'),true);
  assert.equal(matchesDiscoveryCategory(business(),'RESORT'),true);
  assert.equal(matchesDiscoveryCategory(business({category:'hotel'}),'RESORT'),false);
  assert.equal(matchesDiscoveryCategory(business({category:'carpet'}),'RENTAL'),false);
  assert.equal(matchesDiscoveryCategory(business({category:'restaurant'}),'DINING'),true);
  assert.equal(matchesDiscoveryCity(business(),' GOA '),true);
  assert.equal(matchesDiscoveryCity(business({city:'Surat'}),'Goa'),false);
  assert.equal(matchesDiscoveryText(business(),'coastal ROAD'),true);
  assert.equal(matchesDiscoveryText(business(),'reSORT'),true);
  assert.equal(matchesDiscoveryText(business(),'mountain'),false);
});
test('current verified evidence, bounded ratings and sane distance',()=>{
  assert.equal(verifiedDiscoveryListing(business()),true);
  assert.equal(verifiedDiscoveryListing(business({verificationStatus:'VERIFIED'})),true);
  assert.equal(verifiedDiscoveryListing(business({verificationStatus:'rejected'})),false);
  assert.equal(discoveryRating(business({rating:6})),null);
  assert.equal(discoveryRating(business({rating:NaN})),null);
  assert.equal(discoveryRating(business()),4.8);
  assert.equal(discoveryDistance(business({distanceKm:0}),{lat:0,lng:0}),0);
  assert.equal(discoveryDistance(business({latitude:999,distanceKm:Infinity}),{lat:0,lng:0}),null);
  assert.equal(discoveryDistance(business({latitude:15.3,longitude:74.1}),{lat:15.3,lng:74.1}),0);
  assert.equal(discoveryDistance(business({latitude:90,longitude:180}),{lat:-90,lng:0})!>20000,true);
});
