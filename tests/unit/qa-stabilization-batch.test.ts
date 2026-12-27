import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  formatExpenseStopLabel,
  formatExpenseStopOptions,
} from '../../src/app/(traveler)/trips/[id]/tripDestinationUtils.ts';
import {
  MANUAL_RETRY_TIMEOUTS,
  resolveStartupSession,
} from '../../src/features/auth/startupSession.ts';
import {
  getContactDirectionsHref,
  partitionTravelPlanContacts,
} from '../../src/app/(traveler)/trips/[id]/travelPlanContactUtils.ts';
import { getTripDeleteEligibility } from '../../src/lib/tripPermissions.ts';

test('WAK-EXP-STOP-001 displays actual stop name, General for placeholders, and disambiguates duplicates', () => {
  const stops = [
    { _id: 's1', name: 'Primary Stop', currency: 'INR' },
    { _id: 's2', name: 'QA Panaji', currency: 'INR' },
    { _id: 's3', name: 'QA Panaji', currency: 'INR' },
  ];

  assert.equal(formatExpenseStopLabel(stops[0], 'Goa Trip'), 'General');
  assert.equal(formatExpenseStopLabel(stops[1], 'Goa Trip'), 'QA Panaji');

  const options = formatExpenseStopOptions(stops, 'Goa Trip', 'INR');
  assert.deepEqual(
    options.map((o) => o.label),
    ['General (INR)', 'QA Panaji (INR)', 'QA Panaji #2 (INR)'],
  );
  assert.deepEqual(
    options.map((o) => o.displayName),
    ['General', 'QA Panaji', 'QA Panaji #2'],
  );
});

test('WAK-21 uses 20s manual retry window and prevents doomed sub-second readiness probes', async () => {
  assert.equal(MANUAL_RETRY_TIMEOUTS.readinessWindowMs, 20_000);

  const probeDurations: number[] = [];
  const outcome = await resolveStartupSession({
    loadProfile: async () => {
      throw Object.assign(new Error('cold start'), { status: 503 });
    },
    probeReadiness: async (signal) => {
      const start = Date.now();
      return await new Promise((_, reject) => {
        signal.addEventListener('abort', () => {
          probeDurations.push(Date.now() - start);
          reject(signal.reason instanceof Error ? signal.reason : new Error('Request timed out'));
        });
      });
    },
    timeouts: {
      profileTimeoutMs: 200,
      readinessTimeoutMs: 1_200,
      readinessWindowMs: 1_500,
      readinessPollIntervalMs: 50,
    },
  });

  assert.equal(outcome.kind, 'error');
  if (outcome.kind === 'error') {
    assert.equal(outcome.failedStep, 'readiness');
    assert.doesNotMatch(outcome.message, /496ms|Request timed out after \d+ms/i);
  }
  // Only one full probe should run; the remaining <1000ms tail must NOT start a doomed micro-probe.
  assert.equal(probeDurations.length, 1);
  assert.ok(probeDurations[0] >= 1_000, `Expected >=1000ms probe window, got ${probeDurations.join(', ')}`);
});

test('WAK-19 treats address-only contacts as usable with directions and separates Address vs Notes inputs', () => {
  const partitioned = partitionTravelPlanContacts([
    {
      _id: 'c_addr',
      type: 'hotel',
      name: 'Sea Breeze Villa',
      phone: 'Not provided',
      address: 'Baga Beach Rd, Goa',
      isPrimary: true,
    },
    {
      _id: 'c_notes_only',
      type: 'emergency',
      name: 'Legacy Entry',
      phone: 'Not provided',
      notes: 'Old note text',
      isPrimary: false,
    },
  ]);

  assert.equal(partitioned.savedContacts.length, 1);
  assert.equal(partitioned.savedContacts[0]._id, 'c_addr');
  assert.equal(partitioned.suggestedContacts.length, 1);
  assert.equal(partitioned.suggestedContacts[0]._id, 'c_notes_only');
  assert.equal(
    getContactDirectionsHref(partitioned.savedContacts[0].address),
    'https://www.google.com/maps/search/?api=1&query=Baga%20Beach%20Rd%2C%20Goa',
  );

  const prepSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/app/(traveler)/trips/[id]/TravelPlanPreparationSections.tsx'),
    'utf-8',
  );
  assert.match(prepSource, /label="Address"/);
  assert.match(prepSource, /draft\.address/);
  assert.match(prepSource, /label="Notes \(optional\)"/);
  assert.doesNotMatch(prepSource, /label="Address \/ Notes"/);
});

test('WAK-TRIP-LIFE-001 blocks permanent deletion for financial, populated, shared, completed, or archived trips', () => {
  assert.equal(
    getTripDeleteEligibility({
      title: 'Empty Draft',
      status: 'active',
      isArchived: false,
      hasFinancialHistory: false,
      canDeletePermanent: true,
      members: [{ userId: 'u1', role: 'owner', isActive: true }],
      stops: [{ name: 'Primary Stop' }],
      stopCount: 1,
    }).canDelete,
    true,
  );

  assert.equal(getTripDeleteEligibility({title:'Unknown Draft',status:'active',members:[{userId:'u1',role:'owner'}],stops:[]}).canDelete,false);
  assert.equal(getTripDeleteEligibility({title:'Unknown Draft',status:'active',members:[{userId:'u1',role:'owner'}],stops:[]}).shortLabel,'Delete Unavailable');
  assert.equal(getTripDeleteEligibility({title:'Archived Draft',status:'archived',canDeletePermanent:true}).canDelete,false);
  assert.equal(
    getTripDeleteEligibility({
      title: 'Goa',
      hasFinancialHistory: true,
    }).canDelete,
    false,
  );
  assert.equal(
    getTripDeleteEligibility({
      title: 'Goa',
      canDeletePermanent: false,
      deleteBlockedReason: 'Trips with itinerary data cannot be permanently deleted.',
    }).canDelete,
    false,
  );
  assert.equal(
    getTripDeleteEligibility({
      title: 'Goa',
      members: [
        { userId: 'u1', role: 'owner', isActive: true },
        { userId: 'u2', role: 'member', isActive: true },
      ],
    }).canDelete,
    false,
  );
  assert.equal(
    getTripDeleteEligibility({
      title: 'Goa',
      stops: [{ name: 'Panaji', city: 'Panaji' }],
      stopCount: 1,
    }).canDelete,
    false,
  );
  assert.equal(
    getTripDeleteEligibility({
      title: 'Goa',
      status: 'completed',
    }).canDelete,
    false,
  );
  assert.equal(
    getTripDeleteEligibility({
      title: 'Goa',
      isArchived: true,
    }).canDelete,
    false,
  );
});

test('WAK-PLAN-BOOK-001/002, WAK-PLAN-DEST-001, and WAK-INV-SEARCH-001 UI contracts are wired', () => {
  const logisticsSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/app/(traveler)/trips/[id]/TravelPlanLogisticsSections.tsx'),
    'utf-8',
  );
  assert.match(logisticsSrc, /linkedBookingDates/);
  assert.match(logisticsSrc, /linkingKeysRef/);
  assert.match(logisticsSrc, /activeUpcomingFlights/);
  assert.match(logisticsSrc, /onOpenItineraryDate/);

  const timelineSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/app/(traveler)/trips/[id]/TripItineraryTimeline.tsx'),
    'utf-8',
  );
  assert.match(timelineSrc, /isCancelledBooking/);
  assert.match(timelineSrc, /Cancelled/);
  assert.match(timelineSrc, /Linked flight/);
  assert.match(timelineSrc, /General \(default\)/);
  assert.match(timelineSrc, /realStops\.map/);

  const detailsSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/app/(traveler)/trips/[id]/TripDetailsClient.tsx'),
    'utf-8',
  );
  assert.match(detailsSrc, /isFetching/);
  assert.match(detailsSrc, /isError/);
  assert.match(detailsSrc, /Retry search/);
  assert.match(detailsSrc, /No matching users found/);
});
