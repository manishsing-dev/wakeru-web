import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanContactField,
  getContactDirectionsHref,
  getContactMailHref,
  getContactTelHref,
  partitionTravelPlanContacts,
} from '../../src/app/(traveler)/trips/[id]/travelPlanContactUtils.ts';
import {
  formatTripHeaderDestinations,
  getRealDestinationStops,
  getStopDisplayLabel,
  isPlaceholderStop,
} from '../../src/app/(traveler)/trips/[id]/tripDestinationUtils.ts';

const SEVEN_PLACEHOLDER_CONTACTS = [
  { _id: 'c1', type: 'emergency' as const, name: 'Emergency Contact', phone: 'Not provided', isPrimary: true },
  { _id: 'c2', type: 'insurance' as const, name: 'Travel Insurance', phone: 'Not provided', isPrimary: true },
  { _id: 'c3', type: 'hotel' as const, name: 'Hotel', phone: 'Not provided', isPrimary: true },
  { _id: 'c4', type: 'embassy' as const, name: 'Embassy', phone: 'Not provided', isPrimary: true },
  { _id: 'c5', type: 'localEmergency' as const, name: 'Police', phone: 'Not provided', isPrimary: true },
  { _id: 'c6', type: 'localEmergency' as const, name: 'Ambulance', phone: 'Not provided', isPrimary: false },
  { _id: 'c7', type: 'localEmergency' as const, name: 'Fire', phone: 'Not provided', isPrimary: false },
];

test('WAK-19 rejects placeholder strings and counts only contacts with usable fields', () => {
  assert.equal(cleanContactField('Not provided'), '');
  assert.equal(cleanContactField('  n/a '), '');
  assert.equal(cleanContactField(' +91 98765 43210 '), '+91 98765 43210');

  assert.equal(getContactTelHref('Not provided'), undefined);
  assert.equal(getContactTelHref('not provided'), undefined);
  assert.equal(getContactTelHref('+91 98765 43210'), 'tel:+919876543210');
  assert.equal(getContactMailHref('none'), undefined);
  assert.equal(getContactMailHref('concierge@goa.test'), 'mailto:concierge@goa.test');
  assert.equal(
    getContactDirectionsHref('Baga Beach Rd, Goa'),
    'https://www.google.com/maps/search/?api=1&query=Baga%20Beach%20Rd%2C%20Goa',
  );

  // Placeholders-only trip -> 0 saved, 7 suggested
  const allEmpty = partitionTravelPlanContacts(SEVEN_PLACEHOLDER_CONTACTS);
  assert.equal(allEmpty.savedContacts.length, 0);
  assert.equal(allEmpty.suggestedContacts.length, 7);

  // Mix of 6 placeholders + 1 phone contact + 1 email-only contact
  const mixed = partitionTravelPlanContacts([
    ...SEVEN_PLACEHOLDER_CONTACTS.slice(0, 5),
    { _id: 'c8', type: 'hotel', name: 'Sea Breeze Villa', phone: '+91 98765 43210', address: 'Anjuna, Goa', isPrimary: true },
    { _id: 'c9', type: 'emergency', name: 'Concierge', phone: 'Not provided', email: 'help@stay.test', isPrimary: false },
  ]);
  assert.equal(mixed.savedContacts.length, 2);
  assert.equal(mixed.suggestedContacts.length, 5);
});

test('WAK-05 excludes unlocated trip-title and Primary Stop placeholders without breaking matching real destinations', () => {
  const goaTitle = 'QA Demo: Goa Weekend';
  const legacyPlaceholderStop = {
    _id: 'stop_legacy',
    name: 'QA Demo: Goa Weekend',
    currency: 'INR',
    location: { lat: 0, lng: 0 },
  };
  const primaryPlaceholderStop = {
    _id: 'stop_primary',
    name: 'Primary Stop',
    currency: 'INR',
  };

  assert.equal(isPlaceholderStop(legacyPlaceholderStop, goaTitle), true);
  assert.equal(isPlaceholderStop(primaryPlaceholderStop, goaTitle), true);
  assert.equal(getRealDestinationStops([legacyPlaceholderStop], goaTitle).length, 0);
  assert.equal(getStopDisplayLabel(legacyPlaceholderStop, goaTitle), 'No destination yet');
  assert.equal(
    formatTripHeaderDestinations([legacyPlaceholderStop], undefined, goaTitle),
    'Add a destination',
  );

  // Real destination whose name legitimately matches the trip title MUST be preserved
  const realMatchingStop = {
    _id: 'stop_real_goa',
    name: 'Goa',
    city: 'Goa',
    country: 'India',
    location: { lat: 15.4909, lng: 73.8278, formattedAddress: 'Goa, India' },
    currency: 'INR',
  };
  assert.equal(isPlaceholderStop(realMatchingStop, 'Goa'), false);
  assert.equal(getRealDestinationStops([realMatchingStop], 'Goa').length, 1);
  assert.equal(getStopDisplayLabel(realMatchingStop, 'Goa'), 'Goa');
  assert.equal(formatTripHeaderDestinations([realMatchingStop], undefined, 'Goa'), 'Goa');
});
