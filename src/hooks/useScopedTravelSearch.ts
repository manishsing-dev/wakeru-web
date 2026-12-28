import {useEffect,useRef,useState} from 'react';
import {normalizedSearchTerm,searchEntityId,searchTravel,type SearchGroupKind,type TravelSearchApi,type TravelSearchResult} from '../lib/scopedTravelSearch';
export function useScopedTravelSearch(api:TravelSearchApi,userId:string,scopeCurrent:()=>boolean){
 const [term,setTerm]=useState(''),[tripId,setTripId]=useState<string|undefined>(),[focus,setFocus]=useState<SearchGroupKind|undefined>(),[page,setPage]=useState(1),[retry,setRetry]=useState(0);
 const [snapshot,setSnapshot]=useState<{key:string;result:TravelSearchResult|null}>(),generation=useRef(0);
 const normalized=normalizedSearchTerm(term),key=JSON.stringify([userId,normalized,tripId,focus,page,retry]),result=snapshot?.key===key?snapshot.result:undefined;
 useEffect(()=>{
  const id=++generation.current;if(normalized.length<2)return;
  let cancelled=false;const current=()=>!cancelled&&id===generation.current&&scopeCurrent();
  const timer=setTimeout(()=>{if(!current())return;searchTravel(api,{term:normalized,userId,tripId,focus,page},current).then(value=>{if(current())setSnapshot({key,result:value});}).catch(()=>{if(current())setSnapshot({key,result:null});});},300);
  return()=>{cancelled=true;clearTimeout(timer);};
 },[api,userId,scopeCurrent,normalized,tripId,focus,page,retry,key]);
 const invalidate=()=>{generation.current++;setSnapshot(undefined);};
 return {term,result,tripId,focus,page,loading:normalized.length>=2&&snapshot?.key!==key,needsTerm:normalized.length<2,
 changeTerm(value:string){invalidate();setTerm(value.slice(0,80));setFocus(undefined);setPage(1);setRetry(n=>n+1);},
 selectTrip(value:string|undefined){if(value!==undefined&&!searchEntityId(value))return;invalidate();setTripId(value);setFocus(undefined);setPage(1);setRetry(n=>n+1);},
 showAll(){invalidate();setFocus(undefined);setPage(1);setRetry(n=>n+1);},
 changePage(kind:SearchGroupKind,next:number){if((!tripId&&kind!=='trips')||(tripId&&kind!=='expenses'&&kind!=='receipts')||!Number.isSafeInteger(next)||next<1||next>100)return;invalidate();setFocus(tripId?kind:undefined);setPage(next);setRetry(n=>n+1);},
 retry(){invalidate();setRetry(n=>n+1);}};
}
