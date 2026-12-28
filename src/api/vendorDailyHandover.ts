import apiClient from './client';
import { getActiveQueryScope } from '@/lib/queryScope';
import type {VendorFinanceScope} from '@/lib/vendorFinanceScope';
import {collectHandoverPages,verifiedHandoverProperties,verifiedHandoverStays,sortHandoverStays} from '@/lib/vendorDailyHandover';

function assertCurrent(scope:VendorFinanceScope,signal:AbortSignal){
  const active=getActiveQueryScope();
  if(signal.aborted||active.userId!==scope.userId||active.region!==scope.region)throw Error('Current handover account changed.');
}
export async function loadHandoverProperties(scope:VendorFinanceScope,signal:AbortSignal){
  return collectHandoverPages(async(page,limit)=>{
    assertCurrent(scope,signal);
    const response=await apiClient.get<unknown>('/vendor/handovers/properties',{params:{page,limit},regionCode:scope.region,signal,skipRetry:true});
    assertCurrent(scope,signal);
    return verifiedHandoverProperties(response,scope,page,limit);
  });
}
export async function loadHandoverStays(scope:VendorFinanceScope,businessId:string,dateUtc:string,signal:AbortSignal,zone?:string){
  const items=await collectHandoverPages(async(page,limit)=>{
    assertCurrent(scope,signal);
    const response=await apiClient.get<unknown>(`/vendor/businesses/${encodeURIComponent(businessId)}/handovers`,{params:zone?{dateLocal:dateUtc,expectedTimeZone:zone,page,limit}:{dateUtc,page,limit},regionCode:scope.region,signal,skipRetry:true});
    assertCurrent(scope,signal);
    return verifiedHandoverStays(response,scope,businessId,dateUtc,page,limit,zone);
  });
  assertCurrent(scope,signal);
  return {items:sortHandoverStays(items),readCompletedAtUtc:new Date().toISOString()};
}
