import {useEffect,useRef,useState} from 'react';
import {readRecentExpenseSuggestions,type RecentExpenseSuggestion} from '../components/expenses/recentExpenseSuggestions';
export function useRecentExpenseSuggestions(api:{trip(id:string):Promise<unknown>;expenses(id:string,userId:string):Promise<unknown>},tripId:string,userId:string,scopeCurrent:()=>boolean){
 const generation=useRef(0);
 const [result,setResult]=useState<RecentExpenseSuggestion[]|null|undefined>();
 const [loading,setLoading]=useState(false);
 useEffect(()=>()=>{generation.current++;},[]);
 async function load(){
  const request=++generation.current,current=()=>generation.current===request&&scopeCurrent();
  if(!current())return;
  setLoading(true);setResult(undefined);
  const next=await readRecentExpenseSuggestions(api,tripId,userId,current);
  if(!current())return;setResult(next);setLoading(false);
 }
 return {result,loading,load};
}
