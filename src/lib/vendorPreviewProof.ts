type UnknownRow = Record<string, unknown>;
const record = (value: unknown): UnknownRow|null =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as UnknownRow : null;

export function previewOwnedRows<T>(raw:unknown,businessId:string):T[]|null {
  const envelope=record(raw);
  if(envelope?.success!==true || !Array.isArray(envelope.data)) return null;
  const ids=new Set<string>();
  for(const item of envelope.data){
    const row=record(item);
    if(!row || row.businessId!==businessId || typeof row.id!=='string' || !row.id.trim() || ids.has(row.id)) return null;
    ids.add(row.id);
  }
  return envelope.data as T[];
}
export function previewItems<T>(raw:unknown):T[]|null {
  const envelope=record(raw);
  const rows=Array.isArray(raw)?raw:envelope?.success===true?envelope.data:null;
  return Array.isArray(rows)&&rows.every(row=>typeof row?.id==='string'&&row.id.trim())?rows as T[]:null;
}
export function previewChecklist<T>(raw:unknown,businessId:string):T|null {
  const envelope=record(raw),data=record(envelope?.data);
  if(envelope?.success!==true||!data||data.businessId!==businessId||!record(data.lifecycle)||
    !Number.isSafeInteger(data.completedCount)||!Number.isSafeInteger(data.totalCount)||
    typeof data.completedCount!=='number'||typeof data.totalCount!=='number'||data.completedCount<0||data.totalCount<data.completedCount) return null;
  const next=record(data.nextStep);
  if(data.nextStep!=null){
    const base=`/vendor/businesses/${businessId}`;
    if(!next||!['/vendor/account#phone-otp','/vendor/payouts',base,`${base}/media`,`${base}/verification`,`${base}/services?create=1`,`${base}/preview`].includes(String(next.href))||
      typeof next.ctaLabel!=='string'||!next.ctaLabel.trim())return null;
  }
  return data as T;
}
