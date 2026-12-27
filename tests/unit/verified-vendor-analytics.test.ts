import test from 'node:test';
import assert from 'node:assert/strict';
import {verifiedVendorAnalytics,exactAnalyticsMoney,analyticsCsvRows} from '../../src/lib/verifiedVendorAnalytics.ts';
const scope={userId:'u',vendorId:'v',region:'IN' as const};
const raw={reportVersion:'vendor-analytics-v1',businessId:'b',vendorId:'v',regionCode:'IN',source:'recorded_database_rows',queryComplete:true,revenueStatus:'not_verified',
  period:{timeframe:'7d',startAt:'2026-12-20T07:00:00.000Z',endAt:'2026-12-27T07:00:00.000Z',timezone:'UTC',boundary:'start_inclusive_end_exclusive'},
  counts:{impressions:0,views:3,clicks:8,callClicks:0,whatsappClicks:2,directionsClicks:0,offerViews:1,leadRecords:3,confirmedBookings:2},
  moneyStatus:'recorded_groups',spendGroups:[{currency:'KWD',minorUnitExponent:3,amountMinor:'9007199254740995'},{currency:'JPY',minorUnitExponent:0,amountMinor:'123'}]};
test('verified vendor analytics retains exact scope, dates, known zero and precise money',()=>{
 const data=verifiedVendorAnalytics(raw,scope,'b','7d');
 assert.ok(data);assert.equal(data.counts.impressions,0);
 assert.equal(exactAnalyticsMoney(data.spendGroups[0]),'9007199254740.995');
 assert.equal(exactAnalyticsMoney(data.spendGroups[1]),'123');
 const rows=analyticsCsvRows(data);
 assert.ok(rows.some(row=>row[0]==='Start UTC (inclusive)'&&row[1]===raw.period.startAt));
 assert.ok(rows.some(row=>row[0]==='End UTC (exclusive)'&&row[1]===raw.period.endAt));
 assert.ok(rows.some(row=>row[0]==='Recorded ad spend'&&row[1]==='9007199254740.995'&&row[2]==='KWD'));
});
test('legacy, wrong account, range, timestamps or incomplete payloads never enable CSV',()=>{
 for(const value of [{},{...raw,vendorId:'other'},{...raw,regionCode:'US'},{...raw,businessId:'other'},{...raw,queryComplete:false},
 {...raw,period:{...raw.period,endAt:'2026-12-26T07:00:00.000Z'}},{...raw,counts:{...raw.counts,clicks:null}},
 {...raw,spendGroups:[...raw.spendGroups,raw.spendGroups[0]]},{...raw,moneyStatus:'unverified_currency'}])
   assert.equal(verifiedVendorAnalytics(value,scope,'b','7d'),null);
 assert.equal(verifiedVendorAnalytics(raw,scope,'b','90d'),null);
 assert.equal(verifiedVendorAnalytics({...raw,moneyStatus:'unverified_currency',spendGroups:[]},scope,'b','7d')?.moneyStatus,'unverified_currency');
});
