import test from 'node:test';
import assert from 'node:assert/strict';
import { VendorDashboardSummarySchema,validateContract } from '../../src/api/schemas.ts';
const primary={todayNewRequests:2,pendingRequestsTotal:3,upcomingBookings:4,monthEarningsMinor:1500,currency:'INR',
  financialSummaryAccess:'legacy_recorded_reservation_prices_unverified',averageRating:4.8,totalReviews:8,unreadMessages:1,businessesCount:2,verifiedCount:1,underReviewCount:1};
test('WAK vendor scoped dashboard retains complete business counts only, withholds independently caught metrics and legacy nominal money',()=>{
  const parsed=validateContract(VendorDashboardSummarySchema,primary,'dashboard',{strict:true});
  assert.deepEqual(parsed,{financialSummaryAccess:'legacy_recorded_reservation_prices_unverified',businessesCount:2,verifiedCount:1,underReviewCount:1,todayNewRequests:null,pendingRequestsTotal:null,upcomingBookings:null,averageRating:null,totalReviews:null,unreadMessages:null,monthEarningsMinor:null,currency:null});
  const empty=VendorDashboardSummarySchema.parse({...primary,businessesCount:0,verifiedCount:0,underReviewCount:0,todayNewRequests:0,pendingRequestsTotal:0,upcomingBookings:0,totalReviews:0,unreadMessages:0,monthEarningsMinor:0,averageRating:null});
  assert.equal(empty.businessesCount,0);assert.equal(empty.verifiedCount,0);assert.equal(empty.pendingRequestsTotal,null);assert.equal(empty.monthEarningsMinor,null);
  // The current response has no explicit top-level owner or region. Parsing
  // must not manufacture that authority, nor retain arbitrary nested fields.
  assert.equal('vendorAccountId' in VendorDashboardSummarySchema.parse({...primary,privateBusinessAttributes:{canary:'hidden'}}),false);
  assert.doesNotMatch(JSON.stringify(VendorDashboardSummarySchema.parse({...primary,privateBusinessAttributes:{canary:'hidden'}})),/hidden/);
});
test('WAK delegated/restricted dashboard preserves explicit null and rejects inconsistent, missing, string-coerced or old role-unknown summaries',()=>{
  const restricted={...primary,financialSummaryAccess:'restricted',monthEarningsMinor:null,currency:null,businessesCount:1,verifiedCount:1,underReviewCount:0};
  assert.equal(VendorDashboardSummarySchema.parse(restricted).currency,null);
  assert.equal(VendorDashboardSummarySchema.parse(restricted).monthEarningsMinor,null);
  for(const invalid of [
    {...restricted,monthEarningsMinor:0},{...restricted,currency:'INR'},
    {...primary,financialSummaryAccess:undefined},{...primary,monthEarningsMinor:undefined},
    {...primary,businessesCount:'2'},{...primary,businessesCount:null},{...primary,verifiedCount:3},
    {...primary,underReviewCount:0},{...primary,pendingRequestsTotal:'0'},{...primary,unreadMessages:undefined},
  ])assert.equal(VendorDashboardSummarySchema.safeParse(invalid).success,false);
});
