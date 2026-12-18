import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { dedupeClientFinanceTransactions } from '../../src/lib/financeDedupe.ts';
import {
  getDashboardActionRoute,
  isTripEndingSoon,
  resolveEffectiveSettlementTab,
} from '../../src/lib/dashboardNavigation.ts';
import {
  buildChronologicalTimelineEntries,
  initialTripDate,
  timelineLabel,
  selectPlannerBookingHighlight,
} from '../../src/app/(traveler)/trips/[id]/travelPlanTimelineUtils.ts';

test('WAK-34: Dashboard action routes preserve destination tabs and ending-soon filter', () => {
  assert.equal(
    getDashboardActionRoute({
      actionType: 'view_you_owe',
      title: 'You Owe Money',
      message: 'You owe ₹730',
    }),
    '/settlements?tab=payable',
  );

  assert.equal(
    getDashboardActionRoute({
      actionType: 'view_settlements',
      title: 'Pending Settlements',
      message: '1 payment pending',
      actionData: { tab: 'payable' },
    }),
    '/settlements?tab=payable',
  );

  assert.equal(
    getDashboardActionRoute({
      actionType: 'view_settlements',
      title: 'Pending Settlements',
      message: '2 payments pending',
    }),
    '/settlements?tab=pending',
  );

  assert.equal(
    getDashboardActionRoute({
      actionType: 'view_trips',
      title: 'Trip Ending Soon',
      message: '3 trips ending',
      actionData: { filter: 'ending-soon' },
    }),
    '/trips?filter=ending-soon',
  );

  assert.equal(
    resolveEffectiveSettlementTab({ explicitTab: undefined, receivableCount: 0, payableCount: 1 }),
    'payable',
  );
  assert.equal(
    resolveEffectiveSettlementTab({ explicitTab: undefined, receivableCount: 2, payableCount: 1 }),
    'pending',
  );

  const now = new Date('2026-12-17T10:00:00Z').getTime();
  assert.equal(
    isTripEndingSoon({ status: 'active', endDate: '2026-12-19T12:00:00Z' }, now),
    true,
  );
  assert.equal(
    isTripEndingSoon({ status: 'planning', endDate: '2026-12-18T12:00:00Z' }, now),
    true,
  );
  assert.equal(
    isTripEndingSoon({ status: 'active', endDate: '2026-12-25T12:00:00Z' }, now),
    false,
  );
  assert.equal(
    isTripEndingSoon({ status: 'completed', endDate: '2026-12-18T12:00:00Z' }, now),
    false,
  );
});

test('WAK-31: Planner sorts dates chronologically and never invents spurious outside-trip dates', () => {
  const built = buildChronologicalTimelineEntries({
    tripStartDate: '2026-12-18',
    tripEndDate: '2026-12-19',
    tripTitle: 'Goa Express',
    orderedStops: [],
    days: [
      {
        date: '2026-12-18',
        destination: 'Panaji',
        activities: [{ time: '11:30', activity: 'Arrival', category: 'activity' }],
      },
      {
        date: '2026-12-16',
        destination: 'Panaji',
        activities: [{ time: '15:00', activity: 'Early check-in', category: 'stay' }],
      },
      {
        date: '2026-12-30',
        destination: 'Panaji',
        activities: [{ time: '10:00', activity: 'Return train', category: 'transit' }],
      },
    ],
  });

  // Dates must be strictly chronological and NOT invent 2026-12-20
  assert.deepEqual(
    built.entries.map((e) => e.date),
    ['2026-12-16', '2026-12-18', '2026-12-19', '2026-12-30'],
  );
  assert.deepEqual(
    built.entries.map((e) => e.scope),
    ['pre_trip', 'trip', 'trip', 'post_trip'],
  );
  assert.equal(built.tripDaysTotal, 2);
  assert.equal(built.tripDaysPlanned, 1);
  assert.equal(built.outsideDaysCount, 2);
  assert.deepEqual(built.entries.map(timelineLabel), ['Pre-trip', 'Day 1', 'Day 2', 'Post-trip']);
  for (const date of ['2026-12-16', '2026-12-17', '2026-12-30']) {
    assert.equal(initialTripDate('2026-12-18', '2026-12-19', date), '2026-12-18');
  }
  assert.equal(initialTripDate('2026-12-18', '2026-12-19', '2026-12-19'), '2026-12-19');
});

test('WAK-31 dated days do not consume legacy entries for missing trip dates', () => {
  const { entries } = buildChronologicalTimelineEntries({
    tripStartDate: '2026-12-18', tripEndDate: '2026-12-19', orderedStops: [],
    days: [{ date: '2026-12-18', theme: 'Arrival' }, { date: '', theme: 'Walk' }],
  });
  assert.deepEqual(entries.map((entry) => entry.day?.theme), ['Arrival', 'Walk']);
});

test('WAK-32: Ongoing stay shows Current stay and skips past completed bookings', () => {
  const ongoing = selectPlannerBookingHighlight({
    accommodations: [
      {
        _id: 'stay_1',
        hotelName: 'Red thread',
        address: 'Goa',
        checkIn: '2026-12-16',
        checkOut: '2026-12-29',
        confirmationNo: 'CONF1',
        contact: '',
        notes: '',
      },
    ],
    flights: [],
    transports: [],
    selectedDayLinkedIds: new Set(),
    todayIso: '2026-12-17',
  });

  assert.ok(ongoing);
  assert.equal(ongoing.state, 'ongoing');
  assert.equal(ongoing.heading, 'Current stay');
  assert.equal(ongoing.badgeLabel, 'Ongoing stay');

  const pastIgnored = selectPlannerBookingHighlight({
    accommodations: [],
    flights: [
      {
        _id: 'f_past',
        type: 'departure',
        airline: 'IndiGo',
        flightNo: '6E100',
        from: 'BOM',
        to: 'GOX',
        date: '2026-12-10',
        time: '08:00',
      },
    ],
    transports: [
      {
        _id: 'tr_future',
        type: 'train',
        operator: 'Konkan Railway',
        pnr: 'PNR1',
        from: 'MAO',
        to: 'CSMT',
        date: '2026-12-20',
        time: '19:30',
        notes: '',
      },
    ],
    selectedDayLinkedIds: new Set(),
    todayIso: '2026-12-17',
  });

  assert.ok(pastIgnored);
  assert.equal(pastIgnored.kind, 'transport');
  assert.equal(pastIgnored.state, 'upcoming');
  assert.equal(pastIgnored.primaryDateIso, '2026-12-20');
});

test('WAK-30, WAK-33, WAK-27: UI components handle planning badge, loading skeleton KPIs, and client dedup cleanly', () => {
  const carouselSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/dashboard/TripCarousel.tsx'),
    'utf-8',
  );
  assert.match(carouselSrc, /isPlanning\s*\?\s*'Planning'/);

  const expensesSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/app/(traveler)/expenses/ExpensesTabClient.tsx'),
    'utf-8',
  );
  assert.match(expensesSrc, /isExpensesPending/);
  assert.match(expensesSrc, /item\.isPending/);
  assert.match(expensesSrc, /item\.isUnavailable/);

  const txSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/app/(traveler)/finance/transactions/FinanceTransactionsClient.tsx'),
    'utf-8',
  );
  assert.match(txSrc, /dedupeClientFinanceTransactions/);

  // WAK-27: legacy unlinked migrated row matching a canonical expenseId row is suppressed,
  // while two distinct canonical expenses with the same title/date/amount remain separate.
  const deduped = dedupeClientFinanceTransactions([
    {
      _id: 'leg_30k',
      type: 'trip_expense',
      expenseId: null,
      tripId: null,
      isAutoGenerated: true,
      title: 'manish testing',
      date: '2026-12-14T12:00:00.000Z',
      amount: 30000,
      myShare: 30000,
    },
    {
      _id: 'pg_30k',
      type: 'trip_expense',
      expenseId: 'exp_1',
      tripId: 'trip_goa',
      isAutoGenerated: true,
      title: 'manish testing',
      date: '2026-12-14T12:00:00.000Z',
      amount: 30000,
      myShare: 30000,
    },
    {
      _id: 'pg_second',
      type: 'trip_expense',
      expenseId: 'exp_2',
      tripId: 'trip_goa',
      isAutoGenerated: true,
      title: 'manish testing',
      date: '2026-12-14T12:00:00.000Z',
      amount: 30000,
      myShare: 30000,
    },
  ]);
  assert.deepEqual(
    deduped.map((r) => r._id),
    ['pg_30k', 'pg_second'],
  );

  // WAK-29: LeafletMapInner must not rely on CARTO basemaps.cartocdn.com tiles that return "API KEY REQUIRED"
  const leafletSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/map/LeafletMapInner.tsx'),
    'utf-8',
  );
  const activeLeafletSrc = leafletSrc.split('\n').slice(0, 426).join('\n');
  assert.equal(activeLeafletSrc.includes('basemaps.cartocdn.com'), false);
  assert.match(activeLeafletSrc, /World_Light_Gray_Base/);
  assert.match(activeLeafletSrc, /tileerror/);

  // WAK-17: FinanceClient Overview shows skeleton states instead of "No transactions recorded" while loading
  const financeSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/app/(traveler)/finance/FinanceClient.tsx'),
    'utf-8',
  );
  assert.match(financeSrc, /Loading transactions/);
});
