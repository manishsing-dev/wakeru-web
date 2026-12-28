'use client';
import React,{useCallback} from 'react';
import {tripsApi} from '@/api/trips';
import {expensesApi} from '@/api/expenses';
import {getActiveQueryScope} from '@/lib/queryScope';
import {useRegionStore} from '@/stores/region.store';
import {useRecentExpenseSuggestions} from '@/hooks/useRecentExpenseSuggestions';
import {Button} from '@/design-system/components/Button';
import {Typography} from '@/design-system/components/Typography';
import {reviewedRecentSplit,type RecentExpenseSuggestion} from './recentExpenseSuggestions';
const api={trip:(id:string)=>tripsApi.getTrip(id),expenses:(id:string,userId:string)=>expensesApi.getTripExpenses(id,{paidBy:userId,page:1,limit:20,sortBy:'date',view:'full'})};
type Props={tripId:string;userId:string;paidBy:string;members:readonly {userId:string;displayName?:string}[];onUse:(suggestion:RecentExpenseSuggestion,useSplit:boolean)=>void};
export function RecentExpensePicker(props:Props){
 const region=useRegionStore(state=>state.regionCode),scope=getActiveQueryScope();
 if(!props.userId||props.userId!==scope.userId||region!==scope.region||scope.userId==='anon'||!props.members.some(m=>m.userId===props.userId))return null;
 return <Picker key={JSON.stringify([scope.userId,scope.region,props.tripId])} {...props} region={scope.region}/>;
}
function Picker({tripId,userId,paidBy,members,onUse,region}:Props&{region:string}){
 const current=useCallback(()=>{const scope=getActiveQueryScope();return scope.userId===userId&&scope.region===region;},[userId,region]);
 const recent=useRecentExpenseSuggestions(api,tripId,userId,current);
 return <div className="space-y-2">
  <Button variant="outline" size="sm" type="button" disabled={recent.loading} onClick={()=>void recent.load()}>{recent.loading?'Checking recent entries…':recent.result===undefined?'Show my recent entries':'Refresh recent entries'}</Button>
  {recent.result===null&&<Typography variant="caption" color="textSecondary">Current history could not be verified.</Typography>}
  {recent.result?.length===0&&<Typography variant="caption" color="textSecondary">No verified recent entries in this trip.</Typography>}
  {recent.result?.map(suggestion=>{const split=reviewedRecentSplit(suggestion,members.map(m=>m.userId),paidBy,userId);const names=split?.method==='equal'?split.memberIds.map(id=>members.find(m=>m.userId===id)?.displayName||'Member').join(', '):'Personal for me';return <div key={suggestion.id} className="rounded-lg border p-2 space-y-1"><Typography variant="bodySm" weight="semibold">{suggestion.title} · {suggestion.category}</Typography><div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant="outline" onClick={()=>{if(current())onUse(suggestion,false);}}>Use name and category</Button>{split&&<Button type="button" size="sm" variant="outline" onClick={()=>{if(current())onUse(suggestion,true);}}>Also use {split.method==='equal'?'equal split':'personal split'}</Button>}</div>{split&&<Typography variant="caption" color="textSecondary">{names}. Review before saving; amount and payer are not copied.</Typography>}</div>})}
 </div>;
}
