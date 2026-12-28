import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import ts from 'typescript';
import type { SpendReconciliationState } from '../../src/lib/spendReconciliation.ts';

const nodeRequire = createRequire(import.meta.url);
const moduleCache = new Map<string, Record<string, unknown>>();

function loadTsModule<T>(relPathFromRoot: string): T {
  const normalized = path.normalize(relPathFromRoot);
  const cached = moduleCache.get(normalized);
  if (cached) return cached as unknown as T;

  const absPath = path.resolve(process.cwd(), normalized);
  const source = fs.readFileSync(absPath, 'utf-8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
    fileName: absPath,
  });

  const mod: { exports: Record<string, unknown> } = { exports: {} };
  moduleCache.set(normalized, mod.exports);

  const localRequire = (specifier: string) => {
    if (specifier.startsWith('.')) {
      const candidate = path.resolve(path.dirname(absPath), `${specifier}.ts`);
      if (fs.existsSync(candidate)) {
        return loadTsModule<Record<string, unknown>>(
          path.relative(process.cwd(), candidate),
        );
      }
    }
    if (specifier.startsWith('@/')) {
      const candidate = path.resolve(
        process.cwd(),
        'src',
        `${specifier.slice(2)}.ts`,
      );
      if (fs.existsSync(candidate)) {
        return loadTsModule<Record<string, unknown>>(
          path.relative(process.cwd(), candidate),
        );
      }
    }
    return nodeRequire(specifier);
  };

  const wrapper = new vm.Script(
    `(function(exports, require, module, __filename, __dirname) { ${transpiled.outputText} })`,
  );
  const fn = wrapper.runInThisContext();
  fn(mod.exports, localRequire, mod, absPath, path.dirname(absPath));
  return mod.exports as unknown as T;
}

const { computeTripOverviewSnapshot, hasCompleteOverviewExpensePages } = loadTsModule<{
  hasCompleteOverviewExpensePages: (pages: unknown, tripId?: string) => boolean;
  computeTripOverviewSnapshot: (params: Record<string, unknown>) => {
    totalSpent: number | null;
    visibleSpent: number | null;
    coverage: string;
    activityVerified: boolean;
    ledgerTotalDiffers: boolean;
    visibleExpenses: Array<{ _id: string; amountBase?: number }>;
    categoryTotals: Array<{ category: string; amount: number }>;
    topCategory?: { category: string; amount: number };
    topCategoryPercent: number;
    biggestExpense?: { _id: string; amountBase?: number };
    dailyTrend: Array<{ label: string; value: number }>;
    isInitialLoading: boolean;
    isExpensesPending: boolean;
    hasConfirmedEmptyData: boolean;
  };
}>('src/app/(traveler)/trips/[id]/tripOverviewSnapshot.ts');

const {
  resolveTripReportMemberBalances,
  buildTripTextReport,
  buildTripHtmlReport,
} = loadTsModule<{
  resolveTripReportMemberBalances: (
    trip: Record<string, unknown>,
    settlement?: Record<string, unknown> | null,
  ) => Array<{
    userId: string;
    name: string;
    paidBase: number;
    shareBase: number;
    preSettlementNet: number;
    outstandingNet: number | null;
    balanceSource: 'settlement' | 'expense_fallback' | 'unavailable';
  }>;
  buildTripTextReport: (
    trip: Record<string, unknown>,
    expenses?: Array<Record<string, unknown>>,
    options?: { settlement?: Record<string, unknown> | null; reconciliation?: SpendReconciliationState; expenseCoverage?: 'complete' | 'partial' | 'unavailable' },
  ) => string;
  buildTripHtmlReport: (
    trip: Record<string, unknown>,
    expenses?: Array<Record<string, unknown>>,
    options?: { settlement?: Record<string, unknown> | null; reconciliation?: SpendReconciliationState; expenseCoverage?: 'complete' | 'partial' | 'unavailable' },
  ) => string;
}>('src/lib/tripReport.ts');

const GOA_EXPENSES = [
  {
    _id: 'exp_flight', tripId:'trip_goa_1', isPrivateVault:false, isArchived:false,
    title: 'manish testing',
    category: 'transport',
    amountLocal: 50000,
    amountBase: 50000,
    baseCurrency: 'INR',
    date: '2026-12-14T10:00:00.000Z',
    paidByName: 'Manish',
  },
  {
    _id: 'exp_cab', tripId:'trip_goa_1', isPrivateVault:false, isArchived:false,
    title: 'Airport Cab',
    category: 'transport',
    amountLocal: 1000,
    amountBase: 1000,
    baseCurrency: 'INR',
    date: '2026-12-14T12:00:00.000Z',
    paidByName: 'Manish',
  },
  {
    _id: 'exp_ferry', tripId:'trip_goa_1', isPrivateVault:false, isArchived:false,
    title: 'Ferry Pass',
    category: 'transport',
    amountLocal: 800,
    amountBase: 800,
    baseCurrency: 'INR',
    date: '2026-12-14T16:00:00.000Z',
    paidByName: 'Trip Split',
  },
];

const GOA_TRIP = {
  _id: 'trip_goa_1',
  title: 'QA Demo: Goa Weekend',
  status: 'completed',
  baseCurrency: 'INR',
  totalSpentBase: 51800,
  startDate: '2026-12-14T00:00:00.000Z',
  endDate: '2026-12-19T00:00:00.000Z',
  members: [
    {
      userId: 'usr_manish',
      displayName: 'Manish',
      role: 'owner',
      totalPaidBase: 31800,
      totalOwesBase: 20720,
      isActive: true,
    },
    {
      userId: 'usr_friend',
      displayName: 'Trip Split',
      role: 'member',
      totalPaidBase: 1800,
      totalOwesBase: 31080,
      isActive: true,
    },
  ],
  stops: [],
};

const GOA_SETTLEMENT = {
  _id: 'stl_goa_1',
  tripId: 'trip_goa_1',
  baseCurrency: 'INR',
  transactions: [
    {
      id: 'tx_conf_1',
      fromUserId: 'usr_friend',
      fromUserName: 'Trip Split',
      toUserId: 'usr_manish',
      toUserName: 'Manish',
      amount: 500,
      amountBase: 500,
      currency: 'INR',
      status: 'confirmed',
    },
    {
      id: 'tx_conf_2',
      fromUserId: 'usr_friend',
      fromUserName: 'Trip Split',
      toUserId: 'usr_manish',
      toUserName: 'Manish',
      amount: 220,
      amountBase: 220,
      currency: 'INR',
      status: 'confirmed',
    },
    {
      id: 'tx_pending_1',
      fromUserId: 'usr_friend',
      fromUserName: 'Trip Split',
      toUserId: 'usr_manish',
      toUserName: 'Manish',
      amount: 30000,
      amountBase: 30000,
      currency: 'INR',
      status: 'pending',
    },
  ],
};

test('WAK-14 snapshot never shows empty breakdowns while expenses/analytics are still loading', () => {
  const initialPending = computeTripOverviewSnapshot({
    tripTotalSpentBase: 51800,
    tripBaseCurrency: 'INR',
    tripStartDate: '2026-12-14T00:00:00.000Z',
    expenses: [],
    analyticsData: undefined,
    dateRange: 'all',
    recentCutoffMs: null,
    expensesLoading: true,
    analyticsLoading: true,
    expensesError: false,
    analyticsError: false,
  });

  assert.equal(initialPending.totalSpent, 51800);
  assert.equal(initialPending.isInitialLoading, true);
  assert.equal(initialPending.isExpensesPending, true);
  assert.equal(initialPending.hasConfirmedEmptyData, false);
});

test('WAK-14 snapshot unifies All trip & Last 3 days across KPIs, daily chart, and errors', () => {
  const loadedAll = computeTripOverviewSnapshot({
    tripTotalSpentBase: 51800,
    tripBaseCurrency: 'INR',
    tripStartDate: '2026-12-14T00:00:00.000Z',
    expenses: GOA_EXPENSES,
    expensesComplete: true,
    analyticsData: {
      overall: { totalSpent: 51800, expenseCount: 3 },
      byCategory: [{ category: 'transport', totalAmount: 51800 }],
      dailyTrend: [{ date: '2026-12-14', totalAmount: 51800 }],
    },
    dateRange: 'all',
    recentCutoffMs: null,
    expensesLoading: false,
    analyticsLoading: false,
    expensesError: false,
    analyticsError: false,
  });

  assert.equal(loadedAll.isInitialLoading, false);
  assert.equal(loadedAll.hasConfirmedEmptyData, false);
  assert.equal(loadedAll.visibleExpenses.length, 3);
  assert.deepEqual(loadedAll.topCategory, { category: 'transport', amount: 51800 });
  assert.equal(loadedAll.topCategoryPercent, 100);
  assert.equal(loadedAll.biggestExpense?._id, 'exp_flight');
  assert.equal(loadedAll.dailyTrend.length, 1);
  assert.equal(loadedAll.dailyTrend[0].value, 51800);

  const recentEmpty = computeTripOverviewSnapshot({
    tripTotalSpentBase: 51800,
    tripBaseCurrency: 'INR',
    tripStartDate: '2026-12-14T00:00:00.000Z',
    expenses: GOA_EXPENSES,
    expensesComplete: true,
    analyticsData: undefined,
    dateRange: 'recent',
    recentCutoffMs: new Date('2026-12-20T00:00:00.000Z').getTime(),
    expensesLoading: false,
    analyticsLoading: false,
    expensesError: false,
    analyticsError: false,
  });
  assert.equal(recentEmpty.visibleExpenses.length, 0);
  assert.equal(recentEmpty.hasConfirmedEmptyData, true);

  const errored = computeTripOverviewSnapshot({
    tripTotalSpentBase: 51800,
    tripBaseCurrency: 'INR',
    tripStartDate: '2026-12-14T00:00:00.000Z',
    expenses: [],
    analyticsData: undefined,
    dateRange: 'all',
    recentCutoffMs: null,
    expensesLoading: false,
    analyticsLoading: false,
    expensesError: true,
    analyticsError: true,
  });
  assert.equal(errored.hasConfirmedEmptyData, false);
});

test('WAK-24 text and HTML trip reports match Settle Up outstanding balance without ₹720 discrepancy', () => {
  const balances = resolveTripReportMemberBalances(GOA_TRIP, GOA_SETTLEMENT);
  assert.equal(balances.length, 2);
  assert.equal(balances[0].balanceSource, 'settlement');
  assert.equal(balances[0].outstandingNet, 30000);
  assert.equal(balances[0].preSettlementNet, 11080);
  assert.equal(balances[1].outstandingNet, -30000);
  assert.equal(balances[1].preSettlementNet, -29280);

  const textReport = buildTripTextReport(GOA_TRIP, GOA_EXPENSES, {
    settlement: GOA_SETTLEMENT,
  });
  assert.match(textReport, /SETTLE UP OUTSTANDING/);
  assert.match(textReport, /Manish: Gets back ₹30,000\.00/);
  assert.match(textReport, /Trip Split: Owes ₹30,000\.00/);
  assert.match(textReport, /Net before settlements: -₹29,280\.00/);
  assert.doesNotMatch(textReport, /Trip Split: Owes ₹29,280\.00/);

  const htmlReport = buildTripHtmlReport(GOA_TRIP, GOA_EXPENSES, {
    settlement: GOA_SETTLEMENT,
  });
  assert.match(htmlReport, /Gets back ₹30,000\.00/);
  assert.match(htmlReport, /Owes ₹30,000\.00/);
  assert.match(htmlReport, /Net before settlements/);

  // Fully settled trip (no unconfirmed pending transfers)
  const settledTrip = {
    ...GOA_SETTLEMENT,
    transactions: GOA_SETTLEMENT.transactions.slice(0, 2),
  };
  const settledBalances = resolveTripReportMemberBalances(GOA_TRIP, settledTrip);
  assert.equal(settledBalances[0].outstandingNet, 0);
  assert.equal(settledBalances[1].outstandingNet, 0);
  assert.match(
    buildTripTextReport(GOA_TRIP, GOA_EXPENSES, { settlement: settledTrip }),
    /Trip Split: Settled/,
  );

  // Fallback when settlement hasn't loaded yet is explicitly labeled pre-settlement
  const fallbackText = buildTripTextReport(GOA_TRIP, GOA_EXPENSES);
  assert.match(fallbackText, /NET BEFORE SETTLEMENTS/);
  assert.match(fallbackText, /Trip Split: Outstanding unavailable.*Net before settlements: -₹29,280\.00/);
});

test('WAK-05 report preserves spending without presenting a placeholder as a destination', () => {
  const trip = { ...GOA_TRIP, stops: [{ name: GOA_TRIP.title, totalSpentBase: 51800, totalSpentLocal: 51800, currency: 'INR' }] };
  const text = buildTripTextReport(trip, GOA_EXPENSES);
  const html = buildTripHtmlReport(trip, GOA_EXPENSES);
  assert.ok(text.includes('No destination yet — 51,800 INR'));
  assert.ok(html.includes('No destination yet'));
  assert.ok(!text.includes(GOA_TRIP.title + ' — 51,800'));
  const real = { ...trip, stops: [{ ...trip.stops[0], city: 'Panaji' }] };
  assert.ok(buildTripTextReport(real, GOA_EXPENSES).includes('Panaji —'));
  assert.ok(buildTripHtmlReport(real, GOA_EXPENSES).includes('Panaji'));
});

test('WAK-14 complete ledger charts never prefer stale analytics and mismatched server totals remain explicit', () => {
  const expenses = [
    {_id:'older',date:'2026-12-19',amountBase:250,baseCurrency:'INR',category:'food'},
    {_id:'new',date:'2026-12-24',amountBase:175.5,baseCurrency:'INR',category:'food'},
  ];
  assert.equal(hasCompleteOverviewExpensePages([{expenses,pagination:{page:1,total:2,hasMore:false}}]),true);
  assert.equal(hasCompleteOverviewExpensePages([{expenses:expenses.slice(0,1),pagination:{page:1,total:2,hasMore:true}}]),false);
  assert.equal(hasCompleteOverviewExpensePages([{expenses,pagination:{page:1,hasMore:false}}]),false);
  assert.equal(hasCompleteOverviewExpensePages([{expenses:[expenses[0],expenses[0]],pagination:{page:1,total:2}}]),false);
  const params = {
    tripTotalSpentBase:250,tripBaseCurrency:'INR',tripStartDate:'2026-12-19',expenses,
    expensesComplete:true,analyticsData:{overall:{totalSpent:250},byCategory:[{category:'food',totalAmount:250}],dailyTrend:[{date:'2026-12-19',totalAmount:250}]},
    dateRange:'all',recentCutoffMs:null,expensesLoading:false,analyticsLoading:false,expensesError:false,analyticsError:false,
  };
  const snapshot = computeTripOverviewSnapshot(params);
  assert.equal(snapshot.totalSpent,250);
  assert.equal(snapshot.visibleSpent,425.5);
  assert.equal(snapshot.ledgerTotalDiffers,true);
  assert.equal(snapshot.categoryTotals[0].amount,425.5);
  assert.equal(snapshot.dailyTrend.reduce((sum,item)=>sum+item.value,0),425.5);
  const recent = computeTripOverviewSnapshot({...params,dateRange:'recent',recentCutoffMs:Date.parse('2026-12-23')});
  assert.equal(recent.visibleSpent,175.5);
  assert.equal(recent.categoryTotals[0].amount,175.5);
  const refreshed = computeTripOverviewSnapshot({...params,tripTotalSpentBase:425.5});
  assert.equal(refreshed.ledgerTotalDiffers,false);
});


test('WAK14 current complete visible ledger reconciles group, personal and foreign source across range/reload; unverified is not zero', () => {
  const rows = [
    {_id:'group',date:'2026-12-24T12:00:00Z',baseCurrency:'INR',amountBase:900,category:'transport'},
    {_id:'personal-a',date:'2026-12-24T13:00:00Z',currency:'INR',amountLocal:120,category:'food'},
    {_id:'personal-b',date:'2026-12-24T14:00:00Z',baseCurrency:'INR',amountBase:80,category:'food'},
    {_id:'older',date:'2026-12-19T14:00:00Z',baseCurrency:'INR',amountBase:250,category:'food'},
  ];
  const params = {tripTotalSpentBase:1350,tripBaseCurrency:'INR',tripStartDate:'2026-12-19',expenses:rows,expensesComplete:true,expensesLoading:false,expensesError:false,dateRange:'recent',recentCutoffMs:Date.parse('2026-12-23T00:00:00Z'),analyticsData:{overall:{totalSpent:900},byCategory:[{category:'transport',totalAmount:900}],dailyTrend:[{date:'2026-12-24',totalAmount:900}]}};
  const first=computeTripOverviewSnapshot(params);
  assert.equal(first.coverage,'ready'); assert.equal(first.visibleSpent,1100);
  assert.equal(first.dailyTrend[0].value,1100);
  assert.deepEqual(first.categoryTotals.map(item=>[item.category,item.amount]),[['transport',900],['food',200]]);
  assert.equal(first.visibleExpenses.length,3);
  const all=computeTripOverviewSnapshot({...params,dateRange:'all'});
  assert.equal(all.visibleSpent,1350);assert.equal(all.visibleExpenses.length,4);
  const stale=computeTripOverviewSnapshot({...params,expensesFetching:true,tripTotalSpentBase:1450});
  assert.equal(stale.coverage,'loading'); assert.equal(stale.visibleSpent,null);assert.equal(stale.dailyTrend.length,0);
  assert.equal(stale.hasConfirmedEmptyData,false);
  const foreign={_id:'foreign',date:'2026-12-24T16:00:00Z',localCurrency:'IDR',amountLocal:20000,baseCurrency:'INR',amountBase:100,category:'food'};
  const refreshed=computeTripOverviewSnapshot({...params,expenses:[...rows,foreign],tripTotalSpentBase:1450});
  assert.equal(refreshed.visibleSpent,1200);assert.equal(refreshed.dailyTrend[0].value,1200);
  const incomplete=computeTripOverviewSnapshot({...params,expenses:[rows[3]],expensesComplete:false});
  assert.equal(incomplete.coverage,'incomplete');assert.equal(incomplete.visibleSpent,null);assert.equal(incomplete.hasConfirmedEmptyData,false);
  const wrongTrip=computeTripOverviewSnapshot({...params,tripId:'right',expenses:[{...rows[0],tripId:'right'},{...rows[1],tripId:'wrong'}]});
  assert.equal(wrongTrip.coverage,'incomplete');assert.equal(wrongTrip.visibleExpenses.length,1);
  assert.equal(wrongTrip.activityVerified,false);
  assert.equal(hasCompleteOverviewExpensePages([{expenses:[{...rows[0],tripId:'wrong'}],pagination:{page:1,total:1}}],'right'),false);
  assert.equal(hasCompleteOverviewExpensePages([{expenses:rows,pagination:{page:1,total:rows.length,totalPages:2}}]),false);
  assert.equal(hasCompleteOverviewExpensePages([{expenses:[],pagination:{page:1,total:0,totalPages:0}}]),true);
  const unknown=computeTripOverviewSnapshot({...params,expenses:[...rows,{...foreign,baseCurrency:undefined,amountBase:undefined}]});
  assert.equal(unknown.coverage,'unavailable');assert.equal(unknown.visibleSpent,null);assert.equal(unknown.dailyTrend.length,0);
  const empty=computeTripOverviewSnapshot({...params,expenses:[]});
  assert.equal(empty.coverage,'ready');assert.equal(empty.visibleSpent,0);assert.equal(empty.hasConfirmedEmptyData,true);
  const knownZero=computeTripOverviewSnapshot({...params,expenses:[{...foreign,amountBase:0}]});
  assert.equal(knownZero.visibleSpent,0);assert.equal(knownZero.hasConfirmedEmptyData,false);
});

test('WAK-FIN-RECON-001 report keeps authoritative zero or missing legacy total separate from loaded rows', () => {
  const rows = [{title:'Historical original',amountBase:1000}];
  const zeroTrip = {...GOA_TRIP,totalSpentBase:0};
  assert.match(buildTripTextReport(zeroTrip,rows),/TOTAL SPENT \(REPORTED\): ₹0\.00/);
  assert.match(buildTripHtmlReport(zeroTrip,rows),/Reported Trip Spent<\/div>\s*<div class="stat-value">₹0\.00/);
  const missing = {...GOA_TRIP,totalSpentBase:undefined};
  assert.match(buildTripTextReport(missing,rows),/TOTAL SPENT \(REPORTED\): Unavailable/);
  assert.match(buildTripHtmlReport(missing,rows),/Reported Trip Spent<\/div>\s*<div class="stat-value">Unavailable/);
});

test('WAK-FIN-RECON-001 text and printable report show verified net independently of settlement and historical rows', () => {
  const total={grossMinor:'100000',approvedAdjustmentMinor:'-10000',netMinor:'90000',originalExpenseCount:1};
  const reconciliation:SpendReconciliationState={status:'ready',reconciliation:{
    basis:'shared_nonarchived',currency:'INR',baseExponent:2,status:'verified',...total,
    approvedCorrectionCount:1,adjustmentRecordCount:3,categories:[{category:'food',...total}],
    stops:[{stopId:'stop_goa',...total}],legacyComparison:'matches_gross',warningCodes:['LEGACY_TOTAL_IS_GROSS'],
  }};
  const trip={...GOA_TRIP,totalSpentBase:1000};
  const rows=[{title:'Historical original',amountBase:1000},...Array.from({length:3},(_,i)=>({title:'Fixture adjustment '+i,amountBase:25}))].map((r,i)=>({...r,_id:'rec_'+i,tripId:GOA_TRIP._id,baseCurrency:'INR',isPrivateVault:false,isArchived:false}));
  const text=buildTripTextReport(trip,rows,{reconciliation});
  const html=buildTripHtmlReport(trip,rows,{reconciliation});
  for(const output of [text,html]) {
    assert.match(output,/Gross recorded spend: ₹1,000\.00/);
    assert.match(output,/Approved signed adjustments: -₹100\.00/);
    assert.match(output,/Net approved spend: ₹900\.00/);
    assert.match(output,/Adjustment ledger records: 3/);
    assert.doesNotMatch(output,/Net approved spend: ₹(?:925|1,075)\.00/);
  }
  assert.match(text,/LOADED EXPENSE RECORDS \(4\)/);
  assert.match(text,/TOTAL SPENT \(REPORTED\): ₹1,000\.00/);
});

test('PROD-08 never uses names, stale/wrong trip, unsupported status, duplicate transactions or mixed currency for outstanding',()=>{
  const pending=GOA_SETTLEMENT.transactions[2];
  const invalid=[
    {...GOA_SETTLEMENT,isStale:true},
    {...GOA_SETTLEMENT,tripId:'another'},
    {...GOA_SETTLEMENT,baseCurrency:'USD'},
    {...GOA_SETTLEMENT,totalTransactions:4},
    {...GOA_SETTLEMENT,transactions:[{...pending,fromUserId:'unknown',fromUserName:'Trip Split'}]},
    {...GOA_SETTLEMENT,transactions:[{...pending,from:'usr_manish'}]},
    {...GOA_SETTLEMENT,transactions:[{...pending,currency:'USD'}]},
    {...GOA_SETTLEMENT,transactions:[{...pending,status:'rejected'}]},
    {...GOA_SETTLEMENT,transactions:[pending,pending]},
    {...GOA_SETTLEMENT,transactions:[]},
    {...GOA_SETTLEMENT,isFullySettled:true},
  ];
  for(const settlement of invalid) {
    const balances=resolveTripReportMemberBalances(GOA_TRIP,settlement);
    assert.ok(balances.every(row=>row.outstandingNet===null));
    for(const report of [buildTripTextReport(GOA_TRIP,[],{settlement}),buildTripHtmlReport(GOA_TRIP,[],{settlement})]){
      assert.match(report,/Outstanding unavailable/);
      assert.doesNotMatch(report,/Settled \(snapshot\)/);
      assert.match(report,/Outstanding transfers: Unavailable/);
    }
  }
  const sameNames={...GOA_TRIP,members:GOA_TRIP.members.map(m=>({...m,displayName:'Same'}))};
  const known=resolveTripReportMemberBalances(sameNames,GOA_SETTLEMENT);
  assert.deepEqual(known.map(r=>r.outstandingNet),[30000,-30000]);
  const ambiguous={...GOA_TRIP,members:GOA_TRIP.members.map(m=>({...m,id:'duplicate'}))};
  assert.ok(resolveTripReportMemberBalances(ambiguous,GOA_SETTLEMENT).every(r=>r.outstandingNet===null));
});

test('PROD-08 text/HTML export excludes private, unknown-scope, archived and cross-trip rows and receipt/location fields',()=>{
  const shared={_id:'safe',tripId:GOA_TRIP._id,title:'<Shared fixture>',baseCurrency:'INR',amountBase:100,isPrivateVault:false,isArchived:false,
    receiptUrl:'receipt-CANARY',notes:'notes-CANARY',description:'description-CANARY',receiptImages:['image-CANARY'],
    attachments:[{url:'attachment-CANARY'}],location:{name:'location-CANARY'},paidByName:'<Member>'};
  const rows=[
    shared,{...shared,_id:'private',title:'PRIVATE-CANARY',isPrivateVault:true},
    {...shared,_id:'unknown',title:'UNKNOWN-CANARY',isPrivateVault:undefined},
    {...shared,_id:'arch',title:'ARCHIVED-CANARY',isArchived:true},
    {...shared,_id:'cross',title:'CROSS-CANARY',tripId:'wrong'},
    {...shared,_id:'fx',title:'Foreign unknown base',currency:'USD',baseCurrency:'USD',amountBase:100},
    shared,
  ];
  const opts={settlement:GOA_SETTLEMENT,expenseCoverage:'partial' as const};
  const text=buildTripTextReport(GOA_TRIP,rows,opts);
  const html=buildTripHtmlReport(GOA_TRIP,rows,opts);
  for(const output of [text,html]){
    assert.doesNotMatch(output,/CANARY/);
    assert.match(output,/Partial loaded pages only/);
    assert.match(output,/Foreign unknown base/);
    assert.match(output,/Unavailable/);
    assert.match(output,/Confirmed transfers recorded: ₹720\.00/);
    assert.match(output,/Outstanding transfers: ₹30,000\.00/);
  }
  assert.match(text,/Trip completion report/);
  assert.match(text,/SHARED LOADED EXPENSE RECORDS \(2\)/);
  assert.match(html,/&lt;Shared fixture&gt;/);
  assert.doesNotMatch(html,/<Shared fixture>/);
  const noEvidence=buildTripTextReport(GOA_TRIP,rows,{expenseCoverage:'unavailable'});
  assert.doesNotMatch(noEvidence,/Shared fixture/);
  assert.match(noEvidence,/not evidence of zero expenses/);
  const noCurrency=buildTripTextReport({...GOA_TRIP,baseCurrency:undefined},rows,opts);
  assert.match(noCurrency,/Base currency: Unavailable/);
  assert.doesNotMatch(noCurrency,/₹30,000/);
});
