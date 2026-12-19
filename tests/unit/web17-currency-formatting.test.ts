import test from 'node:test';
import assert from 'node:assert/strict';
import { getCurrencyConfig, minorUnitsToMajor } from '../../src/lib/money.ts';

test('WEB-17: resolves ISO 4217 minor-unit exponents for configured and fallback currencies', () => {
  assert.equal(getCurrencyConfig('INR').decimals, 2);
  assert.equal(getCurrencyConfig('JPY').decimals, 0);
  assert.equal(getCurrencyConfig('KWD').decimals, 3);
  assert.equal(getCurrencyConfig('BHD').decimals, 3);
  assert.equal(getCurrencyConfig('KRW').decimals, 0);
  assert.equal(getCurrencyConfig('USD').decimals, 2);
});

test('WEB-17: converts minor units using currency exponents instead of dividing by 100', () => {
  assert.equal(minorUnitsToMajor(1500, 'JPY'), 1500);
  assert.equal(minorUnitsToMajor('1500', 'JPY'), 1500);
  assert.equal(minorUnitsToMajor(1234, 'KWD'), 1.234);
  assert.equal(minorUnitsToMajor('1234', 'KWD'), 1.234);
  assert.equal(minorUnitsToMajor(1234, 'INR'), 12.34);
  assert.equal(minorUnitsToMajor('1234', 'INR'), 12.34);
  assert.equal(minorUnitsToMajor(1234, 'BHD'), 1.234);
  assert.equal(minorUnitsToMajor(5000, 'KRW'), 5000);
  assert.equal(minorUnitsToMajor('-1234', 'KWD'), -1.234);
  assert.equal(minorUnitsToMajor('9007199254741999', 'INR'), 90071992547419.99);
});
