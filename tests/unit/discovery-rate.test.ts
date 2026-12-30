import test from 'node:test';
import assert from 'node:assert/strict';
import {verifiedDiscoveryRate,listingStartingRate,sortListingsByRate} from '../../src/lib/discoveryRate.ts';
import type {Business,BusinessService} from '../../src/types/local.types';
const svc=(id:string,currency:string|undefined,minor:number,businessId='b'):BusinessService=>({id,businessId,currency,basePriceMinor:minor,status:'published',isAvailable:true});
const biz=(id:string,services:BusinessService[])=>({id,services} as Business);
test('listing exact currency exponent, service scope and no inferred fallback',()=>{
  assert.equal(verifiedDiscoveryRate(svc('a','JPY',12345),'b')?.major,12345);
  assert.equal(verifiedDiscoveryRate(svc('a','KWD',12345),'b')?.major,12.345);
  for(const invalid of [svc('a',undefined,500),svc('a','BOGUS',500),svc('a','JPY',0),svc('a','JPY',1.5),svc('a','JPY',500,'foreign'),{...svc('a','JPY',500),status:'draft'},{...svc('a','JPY',500),isAvailable:false}] as BusinessService[])assert.equal(verifiedDiscoveryRate(invalid,'b'),null);
  assert.equal(listingStartingRate(biz('b',[svc('a','JPY',500),svc('b','JPY',100)]))?.minor,100);
  assert.equal(listingStartingRate(biz('b',[svc('a','JPY',500),svc('b','KWD',100)])),null);
});
test('price sort groups exact currencies without invented FX and puts unknown last',()=>{
  const rows=[biz('x',[svc('x','KWD',10,'x')]),biz('y',[svc('y','JPY',900,'y')]),biz('z',[svc('z','JPY',100,'z')]),biz('unknown',[])];
  assert.deepEqual(sortListingsByRate(rows,true).map(x=>x.id),['z','y','x','unknown']);
  assert.deepEqual(sortListingsByRate(rows,false).map(x=>x.id),['y','z','x','unknown']);
});
