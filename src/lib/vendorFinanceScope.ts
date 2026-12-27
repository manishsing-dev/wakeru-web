import type { RegionCode } from '../api/client';
type Row=Record<string,unknown>;
function row(value:unknown):Row|null{return value&&typeof value==='object'&&!Array.isArray(value)?value as Row:null;}
function nonempty(value:unknown):value is string{return typeof value==='string'&&value.trim().length>0&&value===value.trim();}
function knownRegion(value:string):value is RegionCode{return value==='IN'||value==='US'||value==='EU'||value==='SEA';}
export interface VendorFinanceScope{userId:string;region:RegionCode;vendorId:string;}
export function vendorFinanceScope(value:unknown,userId:string,region:string,contextVendorId?:string|null):VendorFinanceScope|null{
  const payload=row(value),vendor=row(payload?.vendor);
  if(payload?.hasVendorAccount!==true||!vendor||!nonempty(vendor.id)||!nonempty(userId)||userId==='anon'||!knownRegion(region)||vendor.regionCode!==region)return null;
  if(contextVendorId&&vendor.id!==contextVendorId)return null;
  return {userId,region,vendorId:vendor.id};
}
export function ownedVendorRow(value:unknown,scope:VendorFinanceScope,regional:boolean):boolean {
  const item=row(value);
  return Boolean(item&&item.vendorAccountId===scope.vendorId&&(!regional||item.regionCode===scope.region));
}
export function ownedVendorRows(value:unknown,scope:VendorFinanceScope):boolean {
  return Array.isArray(value)&&value.every(item=>ownedVendorRow(item,scope,true));
}
export function ownedVendorPayoutSettings(value:unknown,scope:VendorFinanceScope):boolean {
  const item=row(value);
  if(!item||!('payoutAccount' in item))return false;
  if(('vendorAccountId' in item||'regionCode' in item)&&!ownedVendorRow(item,scope,true))return false;
  return item.payoutAccount===null||ownedVendorRow(item.payoutAccount,scope,true);
}
