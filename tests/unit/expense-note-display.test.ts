import assert from 'node:assert/strict';
import test from 'node:test';
import { getExpenseNoteDisplay } from '../../src/lib/expenseNoteDisplay.ts';

test('WAK-EXP-NOTES-001 distinguishes absent notes from protected notes', () => {
  for (const value of [undefined, null, '', '  ', {}, 0]) {
    assert.equal(getExpenseNoteDisplay(value), null);
  }
  for (const value of ['[ENCRYPTED_PII]', ' [encrypted_pii] ', '[REDACTED]']) {
    assert.equal(getExpenseNoteDisplay(value), 'This note is protected and is not available to view.');
  }
});
test('WAK-EXP-NOTES-001 preserves an authorized note and never interprets markup', () => {
  const readable = 'Lunch receipt: <example>\n£12.50';
  assert.equal(getExpenseNoteDisplay(readable), readable);
  assert.equal(getExpenseNoteDisplay('Quoted [REDACTED] in a note'), 'Quoted [REDACTED] in a note');
});
