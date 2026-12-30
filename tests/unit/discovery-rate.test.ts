import test from 'node:test';
import assert from 'node:assert/strict';
import {verifiedDiscoveryRate,listingStartingRate,sortListingsByRate,parseDiscoveryPriceRange,matchesDiscoveryPriceRange} from '../../src/lib/discoveryRate.ts';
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

test('price ranges parse exact currency minor units, inclusive limits and no invented FX',()=>{
  assert.deepEqual(parseDiscoveryPriceRange('KWD','1.234','12.345'),{status:'active',currency:'KWD',minMinor:1234,maxMinor:12345});
  assert.deepEqual(parseDiscoveryPriceRange('JPY','','1500'),{status:'active',currency:'JPY',minMinor:null,maxMinor:1500});
  assert.deepEqual(parseDiscoveryPriceRange('','',''),{status:'inactive'});
  assert.deepEqual(parseDiscoveryPriceRange('INR','',''),{status:'active',currency:'INR',minMinor:null,maxMinor:null});
  for(const args of [['INR','5','4'],['INR','1.001',''],['JPY','1.2',''],['INR','-1',''],['INR','1e3',''],['','1',''],['BOGUS','1',''],['INR','999999999999999999999','']]) assert.equal(parseDiscoveryPriceRange(args[0],args[1],args[2]).status,'invalid');
  const rows=[biz('a',[svc('a','JPY',1000,'a')]),biz('b',[svc('b','JPY',1500,'b')]),biz('c',[svc('c','JPY',1501,'c')]),biz('kwd',[svc('kwd','KWD',1000,'kwd')]),biz('quote',[]),biz('mixed',[svc('x','JPY',1200,'mixed'),svc('y','INR',1200,'mixed')])];
  const range=parseDiscoveryPriceRange('JPY','1000','1500');
  assert.deepEqual(rows.filter(b=>matchesDiscoveryPriceRange(b,range)).map(b=>b.id),['a','b']);
  assert.deepEqual(sortListingsByRate(rows.filter(b=>matchesDiscoveryPriceRange(b,range)),false).map(b=>b.id),['b','a']);
  assert.equal(rows.filter(b=>matchesDiscoveryPriceRange(b,parseDiscoveryPriceRange('JPY','1501','1000'))).length,rows.length);
});
