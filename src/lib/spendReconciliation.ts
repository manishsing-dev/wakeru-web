/** Read-only backend shared spend projection. Minor-unit strings are never coerced to Number. */
export interface SpendReconciliationTotal {
  grossMinor: string | null;
  approvedAdjustmentMinor: string | null;
  netMinor: string | null;
  originalExpenseCount: number | null;
}
export interface SpendReconciliation extends SpendReconciliationTotal {
  basis: 'shared_nonarchived';
  currency: string;
  baseExponent: number;
  status: 'verified' | 'unreconciled';
  approvedCorrectionCount: number | null;
  adjustmentRecordCount: number | null;
  categories: Array<SpendReconciliationTotal & { category: string }>;
  stops: Array<SpendReconciliationTotal & { stopId: string }>;
  legacyComparison: 'matches_both' | 'matches_gross' | 'matches_net' | 'differs' | 'unknown';
  warningCodes: string[];
}
export type SpendReconciliationState =
  | { status: 'loading' | 'unavailable' }
  | { status: 'ready'; reconciliation: SpendReconciliation };
type RecordValue = Record<string, unknown>;
type StopLabel = { _id?: string; id?: string; name?: string };

const asRecord = (value: unknown): RecordValue | null =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as RecordValue : null;
const isMinor = (value: unknown): value is string => typeof value === 'string' && /^-?\d+$/.test(value);
const isNullableCount = (value: unknown): value is number | null =>
  value === null || (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0);

function readTotal(raw: unknown): SpendReconciliationTotal | null {
  const row = asRecord(raw);
  if (!row) return null;
  const { grossMinor, approvedAdjustmentMinor, netMinor, originalExpenseCount } = row;
  if (!(grossMinor === null || isMinor(grossMinor)) ||
      !(approvedAdjustmentMinor === null || isMinor(approvedAdjustmentMinor)) ||
      !(netMinor === null || isMinor(netMinor)) || !isNullableCount(originalExpenseCount)) return null;
  if ((grossMinor !== null && BigInt(grossMinor) < BigInt(0)) ||
      (netMinor !== null && BigInt(netMinor) < BigInt(0)) ||
      (grossMinor === null) !== (originalExpenseCount === null)) return null;
  if (netMinor !== null && (grossMinor === null || approvedAdjustmentMinor === null ||
      BigInt(grossMinor) + BigInt(approvedAdjustmentMinor) !== BigInt(netMinor))) return null;
  return { grossMinor, approvedAdjustmentMinor, netMinor, originalExpenseCount };
}
function readGroups<K extends 'category' | 'stopId'>(raw: unknown, key: K): Array<SpendReconciliationTotal & Record<K,string>> | null {
  if (!Array.isArray(raw)) return null;
  const seen = new Set<string>();
  const result: Array<SpendReconciliationTotal & Record<K,string>> = [];
  for (const item of raw) {
    const record = asRecord(item), total = readTotal(item);
    if (!record || !total || typeof record[key] !== 'string' || !record[key] || seen.has(record[key])) return null;
    seen.add(record[key]);
    result.push({...total,[key]:record[key]} as SpendReconciliationTotal & Record<K,string>);
  }
  return result;
}
function groupTotalsMatch(rows: SpendReconciliationTotal[], total: SpendReconciliationTotal, verified: boolean): boolean {
  if (total.grossMinor === null) return rows.length === 0;
  if (rows.some(row=>row.grossMinor === null || row.originalExpenseCount === null) ||
      rows.reduce((sum,row)=>sum+BigInt(row.grossMinor!),BigInt(0)) !== BigInt(total.grossMinor) ||
      rows.reduce((sum,row)=>sum+row.originalExpenseCount!,0) !== total.originalExpenseCount) return false;
  if (!verified) return rows.every(row=>row.approvedAdjustmentMinor===null&&row.netMinor===null);
  return rows.every(row=>row.approvedAdjustmentMinor!==null&&row.netMinor!==null) &&
    rows.reduce((sum,row)=>sum+BigInt(row.approvedAdjustmentMinor!),BigInt(0)) === BigInt(total.approvedAdjustmentMinor!) &&
    rows.reduce((sum,row)=>sum+BigInt(row.netMinor!),BigInt(0)) === BigInt(total.netMinor!);
}
/** Validate the exact wire contract and retain only approved aggregate fields. */
export function parseSpendReconciliation(raw:unknown):SpendReconciliation|null {
  const row=asRecord(raw),total=readTotal(raw);
  if(!row||!total||row.basis!=='shared_nonarchived'||
    typeof row.currency!=='string'||!/^[A-Z]{3}$/.test(row.currency)||
    typeof row.baseExponent!=='number'||!Number.isInteger(row.baseExponent)||row.baseExponent<0||row.baseExponent>4||
    (row.status!=='verified'&&row.status!=='unreconciled')||
    !isNullableCount(row.approvedCorrectionCount)||!isNullableCount(row.adjustmentRecordCount)||
    (row.legacyComparison!=='matches_both'&&row.legacyComparison!=='matches_gross'&&row.legacyComparison!=='matches_net'&&row.legacyComparison!=='differs'&&row.legacyComparison!=='unknown')||
    !Array.isArray(row.warningCodes)||!row.warningCodes.every(code=>typeof code==='string'))return null;
  const categories=readGroups(row.categories,'category'),stops=readGroups(row.stops,'stopId');
  if(!categories||!stops)return null;
  const verified=row.status==='verified';
  if(verified?(total.grossMinor===null||total.approvedAdjustmentMinor===null||total.netMinor===null||
      row.approvedCorrectionCount===null||row.adjustmentRecordCount===null||row.legacyComparison==='unknown'||row.legacyComparison==='differs'):
    (total.approvedAdjustmentMinor!==null||total.netMinor!==null||row.approvedCorrectionCount!==null||row.adjustmentRecordCount!==null))return null;
  if(!groupTotalsMatch(categories,total,verified)||!groupTotalsMatch(stops,total,verified))return null;
  return {basis:'shared_nonarchived',currency:row.currency,baseExponent:row.baseExponent,status:row.status,...total,
    approvedCorrectionCount:row.approvedCorrectionCount,adjustmentRecordCount:row.adjustmentRecordCount,
    categories,stops,legacyComparison:row.legacyComparison,warningCodes:[...row.warningCodes]};
}
/** Format exact minor units with the server's exponent. Never use floating-point monetary totals. */
export function formatReconciliationMinor(minor:string|null,currency:string,exponent:number,signed=false):string {
  if(!isMinor(minor)||!/^[A-Z]{3}$/.test(currency)||!Number.isInteger(exponent)||exponent<0||exponent>4)return 'Unavailable';
  const value=BigInt(minor),sign=value<BigInt(0)?'-':signed&&value>BigInt(0)?'+':'';
  const abs=value<BigInt(0)?-value:value,scale=BigInt(10)**BigInt(exponent),whole=abs/scale;
  const fraction=(abs%scale).toString().padStart(exponent,'0');
  try {
    const fmt=new Intl.NumberFormat(currency==='INR'?'en-IN':'en-US',{style:'currency',currency,minimumFractionDigits:exponent,maximumFractionDigits:exponent});
    return sign+fmt.formatToParts(whole).map(part=>part.type==='fraction'?fraction:part.value).join('');
  } catch {return sign+currency+' '+whole.toString()+(exponent?'.'+fraction:'');}
}
export const SPEND_RECONCILIATION_BASIS='Shared, non-archived expense records; private-vault expenses excluded.';
export const SPEND_RECONCILIATION_NOTE='Adjustment ledger records can represent reimbursements. Their row amounts are not the signed spend correction, and this projection does not determine payments or balances owed.';
export function reconciliationRows(report:SpendReconciliation) {
  const amount=(minor:string|null,signed=false)=>formatReconciliationMinor(minor,report.currency,report.baseExponent,signed);
  return [
    {label:'Gross recorded spend',value:amount(report.grossMinor)},
    {label:'Approved signed adjustments',value:amount(report.approvedAdjustmentMinor,true)},
    {label:'Net approved spend',value:amount(report.netMinor)},
    {label:'Original expenses',value:String(report.originalExpenseCount??'Unavailable')},
    {label:'Approved corrections',value:String(report.approvedCorrectionCount??'Unavailable')},
    {label:'Adjustment ledger records',value:String(report.adjustmentRecordCount??'Unavailable')},
  ];
}
export function reconciliationWarning(report:SpendReconciliation):string|null {
  if(report.status==='unreconciled')return 'Shared spend could not be fully reconciled. The approved adjustment and net are unavailable; no missing correction or refund is inferred.';
  if(report.legacyComparison==='matches_gross')return 'The previously reported trip total matches gross, not adjusted net. The verified net is shown separately.';
  return null;
}
export function reconciliationGroupRows(report:SpendReconciliation,stops:StopLabel[]=[]) {
  if(report.status!=='verified')return {categories:[],stops:[]};
  const values=(row:SpendReconciliationTotal)=>({
    gross:formatReconciliationMinor(row.grossMinor,report.currency,report.baseExponent),
    adjustment:formatReconciliationMinor(row.approvedAdjustmentMinor,report.currency,report.baseExponent,true),
    net:formatReconciliationMinor(row.netMinor,report.currency,report.baseExponent), count:row.originalExpenseCount,
  });
  return {
    categories:report.categories.map(row=>({label:row.category.replace(/_/g,' '),...values(row)})),
    stops:report.stops.map(row=>{
      const index=stops.findIndex(stop=>(stop._id??stop.id)===row.stopId),name=index>=0?stops[index].name:undefined;
      const duplicate=name&&stops.filter(stop=>stop.name===name).length>1;
      return {label:name?duplicate?name+' (stop '+(index+1)+')':name:'Stop not listed in this summary',...values(row)};
    }),
  };
}
export function buildReconciliationReportLines(state:SpendReconciliationState,stops?:StopLabel[]):string[] {
  if(state.status!=='ready')return [state.status==='loading'?'Shared spend reconciliation is loading; verified net unavailable.':'Shared spend reconciliation unavailable.'];
  const report=state.reconciliation,warning=reconciliationWarning(report),groups=reconciliationGroupRows(report,stops);
  const lines=[SPEND_RECONCILIATION_BASIS+' Base currency: '+report.currency+'.',...reconciliationRows(report).map(row=>row.label+': '+row.value)];
  if(warning)lines.push(warning);
  lines.push(SPEND_RECONCILIATION_NOTE);
  for(const [name,rows] of [['Categories',groups.categories],['Stops',groups.stops]] as const) {
    if(rows.length)lines.push(name+' (verified shared spend):',...rows.map(row=>row.label+': gross '+row.gross+', adjustment '+row.adjustment+', net '+row.net+' · '+row.count+' original expenses'));
  }
  return lines;
}
