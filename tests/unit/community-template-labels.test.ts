import assert from 'node:assert/strict';
import test from 'node:test';
import { formatItineraryDay, formatTemplateCount } from '../../src/lib/communityTemplateLabels.ts';

test('template counts use the singular only for one result', () => {
  assert.equal(formatTemplateCount(0, 'en-IN'), '0 templates');
  assert.equal(formatTemplateCount(1, 'en-IN'), '1 template');
  assert.equal(formatTemplateCount(2, 'en-IN'), '2 templates');
  assert.equal(formatTemplateCount(1000, 'de-DE'), '1.000 templates');
});

test('itinerary renders blank, custom, and prefixed titles once', () => {
  assert.equal(formatItineraryDay(1, ''), 'Day 1');
  assert.equal(formatItineraryDay(1, 'Goa Weekend'), 'Day 1: Goa Weekend');
  assert.equal(formatItineraryDay(1, 'Day 1: Day 1: Goa Weekend'), 'Day 1: Goa Weekend');
  assert.equal(formatItineraryDay(2, 'Day 2'), 'Day 2');
  assert.equal(formatItineraryDay(1, 'Day 10 preview'), 'Day 1: Day 10 preview');
});
