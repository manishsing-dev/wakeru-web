/** Mirrors backend settlementStatusCounts without assigning unknown rows to pending. */
export type KnownSettlementStatus = 'pending' | 'initiated' | 'confirmed' | 'disputed' | 'rejected';
export type ReviewedSettlementStatus = KnownSettlementStatus | 'unknown';

export function reviewedSettlementStatus(status: unknown): ReviewedSettlementStatus {
  return status === 'pending' || status === 'initiated' || status === 'confirmed' || status === 'disputed' || status === 'rejected'
    ? status : 'unknown';
}

export function isOutstandingSettlement(status: unknown): boolean {
  const reviewed = reviewedSettlementStatus(status);
  return reviewed !== 'confirmed' && reviewed !== 'unknown';
}

export function settlementStatusSnapshot(transactions: ReadonlyArray<{ status?: unknown }>) {
  const counts = { pending:0, initiated:0, confirmed:0, disputed:0, rejected:0, unknown:0 };
  for (const row of transactions) counts[reviewedSettlementStatus(row?.status)]++;
  const total = transactions.length;
  return {
    ...counts, total,
    outstanding:counts.pending+counts.initiated+counts.disputed+counts.rejected,
    isFullySettled:total>0 && counts.confirmed===total,
  };
}

function onlyKeys(value: Record<string,unknown>, allowed: string[]): boolean {
  return Object.keys(value).every(key=>allowed.includes(key));
}

function record(value: unknown): Record<string,unknown> | undefined {
  return value && typeof value==='object' && !Array.isArray(value) ? value as Record<string,unknown> : undefined;
}

/** Reject an older/malformed summary rather than rewrite the downloaded server snapshot. */
export function isVerifiedSettlementJsonExport(value: unknown): boolean {
  const envelope=record(value);
  const data=record(envelope?.data), summary=record(data?.summary);
  if(envelope?.success!==true||!onlyKeys(envelope,['success','data'])||!data||!summary||!Array.isArray(data.transactions)||
    !onlyKeys(data,['tripName','baseCurrency','calculatedAt','transactions','summary'])||
    !onlyKeys(summary,['totalTransactions','totalAmount','pendingCount','initiatedCount','confirmedCount','disputedCount','rejectedCount','isFullySettled'])||
    typeof data.baseCurrency!=='string'||!/^[A-Z]{3}$/.test(data.baseCurrency))return false;
  const rows=data.transactions.map(record);
  if(rows.some(row=>!row||!onlyKeys(row,['from','to','amount','currency','status','upiLink'])||typeof row.from!=='string'||typeof row.to!=='string'||
    row.currency!==data.baseCurrency||typeof row.amount!=='number'||!Number.isFinite(row.amount)||
    !Object.prototype.hasOwnProperty.call(row,'upiLink')||row.upiLink!==null))return false;
  const counts=settlementStatusSnapshot(rows.map(row=>({status:row?.status})));
  return counts.unknown===0&&summary.totalTransactions===counts.total&&
    summary.pendingCount===counts.pending&&summary.initiatedCount===counts.initiated&&
    summary.confirmedCount===counts.confirmed&&summary.disputedCount===counts.disputed&&summary.rejectedCount===counts.rejected&&
    summary.isFullySettled===counts.isFullySettled&&typeof summary.totalAmount==='number'&&Number.isFinite(summary.totalAmount);
}

/** Read the fixed export columns including escaped CSV fields; never rewrite the server bytes. */
function parseCsv(text: string): string[][] | null {
  const rows:string[][]=[];
  let row:string[]=[], field='', quoted=false, quoteEnded=false;
  const pushField=()=>{row.push(field);field='';quoteEnded=false;};
  const pushRow=()=>{pushField();rows.push(row);row=[];};
  for(let index=0;index<text.length;index++){
    const c=text[index];
    if(quoted){
      if(c==='"'){
        if(text[index+1]==='"'){field+='"';index++;}
        else{quoted=false;quoteEnded=true;}
      }else field+=c;
    }else if(c===','){pushField();}
    else if(c==='\n'||c==='\r'){
      if(c==='\r'&&text[index+1]==='\n')index++;
      pushRow();
    }else if(quoteEnded)return null;
    else if(c==='"'){
      if(field!=='')return null;
      quoted=true;
    }else field+=c;
  }
  if(quoted)return null;
  if(row.length>0||field!==''||quoteEnded)pushRow();
  return rows;
}

export function isVerifiedSettlementCsvExport(value:unknown): value is string {
  if(typeof value!=='string')return false;
  const rows=parseCsv(value);
  const header=['From','To','Amount','Currency','Status','UPI Link'];
  if(!rows?.length||rows[0].length!==header.length||rows[0].some((value,i)=>value!==header[i]))return false;
  const currency=rows[1]?.[3];
  return rows.slice(1).every(row=>row.length===6&&row[2].trim()!==''&&Number.isFinite(Number(row[2]))&&
    /^[A-Z]{3}$/.test(row[3])&&row[3]===currency&&reviewedSettlementStatus(row[4])!=='unknown'&&row[5]==='');
}
