export type NotificationScope={userId:string;region:string;revision:number;regionRevision?:number};
type Obj=Record<string,unknown>;
const obj=(value:unknown):Obj|null=>value!==null&&typeof value==='object'&&!Array.isArray(value)?value as Obj:null;
const id=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z0-9:_-]{1,128}$/.test(v);
const count=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const date=(v:unknown):v is string=>typeof v==='string'&&Number.isFinite(Date.parse(v));
const terminal=new Set(['confirmed','withdrawn','rejected','superseded','disputed']);
const pick=(row:Obj,names:readonly string[]):Obj=>Object.fromEntries(names.filter(k=>['string','number','boolean'].includes(typeof row[k])&&!(typeof row[k]==='number'&&!Number.isFinite(row[k]))).map(k=>[k,row[k]]));
export const sameNotificationScope=(a:NotificationScope,b:NotificationScope)=>a.userId!=='anon'&&a.userId===b.userId&&a.region===b.region&&a.revision===b.revision&&(a.regionRevision??0)===(b.regionRevision??0);
export function notificationKeyMatches(key:readonly unknown[],scope:NotificationScope,kind?:'list'|'unreadCount'|'stats'){
  const tail=obj(key.at(-1));
  return key[0]==='notifications'&&(!kind||key[1]===kind)&&!!tail&&sameNotificationScope(scope,tail as unknown as NotificationScope);
}
export const notificationListKey=(scope:NotificationScope,filters?:Record<string,unknown>)=>['notifications','list',filters??{},scope] as const;
export const notificationUnreadKey=(scope:NotificationScope)=>['notifications','unreadCount',scope] as const;
export const notificationStatsKey=(scope:NotificationScope)=>['notifications','stats',scope] as const;
export type NotificationPage<T>={notifications:T[];unreadCount:number;pagination:{total:number;page:number;limit:number;pages:number;hasMore:boolean};asOf:string;viewerId?:string};
export function readNotificationPage<T>(raw:unknown,scope:NotificationScope,expected:{page:number;limit:number}):NotificationPage<T>{
  const response=obj(raw),payload=obj(response?.data),paging=obj(payload?.pagination);
  if(response?.success!==true||!payload||!Array.isArray(payload.notifications)||!count(payload.unreadCount)||
      (payload.viewerId!==undefined&&payload.viewerId!==scope.userId)||!paging||!count(paging.total)||paging.page!==expected.page||paging.limit!==expected.limit||
      !count(paging.pages)||paging.pages!==Math.ceil(paging.total/expected.limit)||typeof paging.hasMore!=='boolean'||paging.hasMore!==(expected.page*expected.limit<paging.total)||
      payload.notifications.length!==Math.min(expected.limit,Math.max(0,paging.total-(expected.page-1)*expected.limit)))
    throw new Error('Current notifications unavailable. Refresh to try again.');
  const seen=new Set<string>(), external=new Set<string>();
  const notifications=payload.notifications.map(v=>{
    const row=obj(v),rid=row?._id??row?.id;
    if(!row||!id(rid)||seen.has(rid)||(row._id!==undefined&&row._id!==rid)||(row.id!==undefined&&row.id!==rid)||
      row.userId!==scope.userId||typeof row.isRead!=='boolean'||typeof row.title!=='string'||typeof row.message!=='string'||typeof row.type!=='string'||!date(row.createdAt)||
      (row.notificationId!==undefined&&(!id(row.notificationId)||external.has(row.notificationId))))
      throw new Error('Current notifications unavailable. Refresh to try again.');
    seen.add(rid);if(id(row.notificationId))external.add(row.notificationId);
    const data=obj(row.data);
    return {...pick(row,['_id','id','notificationId','userId','type','title','message','isRead','read','readAt','createdAt','updatedAt','actionUrl','deepLink','category','priority','icon','imageUrl']),
      _id:rid,id:rid,isActionable:row.isActionable===true,
      data:data?pick(data,['tripId','expenseId','bookingId','transactionId','claimId','claimStatus','resolvedAt','settlementId','invitationId','requestId','inviterUid','invitedBy','fromUserId','fromUid','toUid','senderUid','receiverUid','type','actionUrl','url','amount','baseCurrency','currency','reason','version','releaseId']):{},
      actionButtons:Array.isArray(row.actionButtons)?row.actionButtons.map(obj).filter((b):b is Obj=>!!b).map(b=>pick(b,['label','action','value','icon','style','actionUrl'])):[],
    } as unknown as T;
  });
  if(notifications.filter(v=>!(v as unknown as Obj).isRead).length>payload.unreadCount)throw new Error('Current notification count unavailable.');
  return {notifications,unreadCount:payload.unreadCount,pagination:{total:paging.total,page:expected.page,limit:expected.limit,pages:paging.pages,hasMore:paging.hasMore},asOf:date(payload.asOf)?payload.asOf:new Date().toISOString(),viewerId:scope.userId};
}
export function readNotificationCount(raw:unknown):number{
  const root=obj(raw),value=obj(root?.data)?.unreadCount;
  if(root?.success!==true||!count(value))throw new Error('Unread notification count unavailable.');
  return value;
}
export function readNotificationReceipt(raw:unknown,scope:NotificationScope,notificationId:string){
  const root=obj(raw),row=obj(obj(root?.data)?.notification);
  if(root?.success!==true||!row||row.userId!==scope.userId||row.isRead!==true||!id(row._id??row.id)||
    (row.id!==undefined&&row.id!==(row._id??row.id))||![row._id,row.id,row.notificationId].includes(notificationId)||
    (row.readAt!==null&&!date(row.readAt)))throw new Error('The server did not confirm this notification read state. Refresh before retrying.');
  return pick(row,['_id','id','notificationId','userId','isRead','readAt']);
}
export function assertNotificationSuccess(raw:unknown){
  if(obj(raw)?.success!==true)throw new Error('Notification change not confirmed. Refresh before retrying.');
}
export function readNotificationStats(raw:unknown){
  const root=obj(raw),payload=root?.data,stats=Array.isArray(payload)?payload:obj(payload)?.stats;
  if(root?.success!==true||!Array.isArray(stats))throw new Error('Notification totals unavailable.');
  let total=0,unread=0;const groups=new Set<string>();
  for(const v of stats){const row=obj(v);if(!row||typeof row._id!=='string'||groups.has(row._id)||!count(row.total)||!count(row.unread)||row.unread>row.total)throw new Error('Notification totals unavailable.');
    groups.add(row._id);total+=row.total;unread+=row.unread;
  }
  if(!count(total)||!count(unread))throw new Error('Notification totals unavailable.');
  return {total,unread};
}
/** Only outstanding, current server-declared work. Generic navigation and old
 * informational notices are not actionable counts. Never executes a decision. */
export function reviewNotificationDestination(raw:unknown):string|null{
  const row=obj(raw),d=obj(row?.data);
  if(!row||row.isActionable!==true||!d||terminal.has(String(d.claimStatus)))return null;
  switch(row.type){
    case 'TRIP_INVITATION':return id(d.invitationId)&&id(d.tripId)?'/invitations':null;
    case 'TRIP_JOIN_REQUEST':return id(d.requestId)&&id(d.tripId)?'/requests':null;
    case 'FRIEND_REQUEST':return id(d.requestId)?'/friends':null;
    case 'TRIP_FRIEND_INVITE':case 'TRIP_INVITE':return id(d.tripId)&&id(d.inviterUid||d.invitedBy||d.fromUserId)?'/friends':null;
    case 'SETTLEMENT_REQUEST':case 'PAYMENT_REMINDER':{
      if(!id(d.tripId)||!id(d.transactionId)||!Array.isArray(row.actionButtons))return null;
      if(id(d.claimId)&&row.actionButtons.some(b=>['confirm_payment','reject_payment'].includes(String(obj(b)?.action))))return '/settlements/'+encodeURIComponent(d.tripId);
      if(row.type==='PAYMENT_REMINDER'&&!d.claimId&&row.actionButtons.some(b=>obj(b)?.action==='view_settlement'))return '/settlements/'+encodeURIComponent(d.tripId)+'?reviewTransfer='+encodeURIComponent(d.transactionId);
      return null;
    }
    default:return null;
  }
}
export function reviewNotificationPageSummary<T>(page:NotificationPage<T>|undefined){
  return page?{unread:page.unreadCount,reviewableOnPage:page.notifications.filter(v=>!!reviewNotificationDestination(v)).length,scanned:page.notifications.length,total:page.pagination.total,asOf:page.asOf,hasMore:page.pagination.hasMore}:null;
}

export function welcomeNotificationLinks(raw:unknown){
  const row=obj(raw);if(row?.type!=='WELCOME'||!Array.isArray(row.actionButtons))return [];
  return [ {action:'create_trip',label:'Create trip',route:'/trips/create'}, {action:'add_friends',label:'Add friends',route:'/friends'} ].filter(x=>Array.isArray(row.actionButtons)&&row.actionButtons.some(b=>obj(b)?.action===x.action));
}
