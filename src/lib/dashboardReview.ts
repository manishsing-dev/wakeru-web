/** Explicit current server dashboard data only. Transport failures or missing
 * totals must not masquerade as a successful zero-user/zero-action dashboard. */
export function readDashboardResponse<T>(response:{success?:boolean;data?:T},required?:keyof T):T{
  const data=response.data;
  if(response.success!==true||!data||typeof data!=='object'||Array.isArray(data)||(required&&!Object.prototype.hasOwnProperty.call(data,required)))
    throw new Error('Current dashboard unavailable.');
  if(required){
    const value=data[required];
    if(['activeTrips','categories','pendingActions'].includes(String(required))&&!Array.isArray(value))throw new Error('Current dashboard section unavailable.');
    if(required==='quickStats'){
      const total=(value as unknown as {totalTrips?:unknown}|null)?.totalTrips;
      if(typeof total!=='number'||!Number.isSafeInteger(total)||total<0)throw new Error('Current dashboard totals unavailable.');
    }
    if(required==='balances'&&(!value||typeof value!=='object'||Array.isArray(value)))throw new Error('Current dashboard balances unavailable.');
  }
  return data;
}
