import { normalizedSearchTerm, type TravelSearchResult } from './scopedTravelSearch.ts';

export type TravelSearchPresentation = 'initial'|'short'|'loading'|'denied'|'error'|'empty'|'results';

/** Presentation only. A notice is not verified emptiness; preserve existing source/page controls. */
export function travelSearchPresentation(state:{
 term:string;
 needsTerm:boolean;
 loading:boolean;
 result:TravelSearchResult|null|undefined;
}):TravelSearchPresentation {
 if(state.needsTerm)return normalizedSearchTerm(state.term).length===0?'initial':'short';
 if(state.loading)return 'loading';
 if(state.result?.denied)return 'denied';
 if(!state.result)return 'error';
 if(state.result.groups.length>0&&state.result.groups.every(group=>group.hits.length===0&&!group.notice))return 'empty';
 return 'results';
}
