import assert from 'node:assert/strict';
import test from 'node:test';
import { editableExpenseNote, expenseNotePayload, getExpenseNoteDisplay, isProtectedExpenseNote } from '../../src/lib/expenseNoteDisplay.ts';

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

test('protected notes are never editable or emitted in an update, including attempted replacement', () => {
  for (const value of ['[ENCRYPTED_PII]', ' [encrypted_pii] ', '[REDACTED]']) {
    assert.equal(isProtectedExpenseNote(value), true);
    assert.equal(editableExpenseNote(value), '');
    assert.deepEqual(expenseNotePayload('', true, value), {});
    assert.deepEqual(expenseNotePayload('Attempted replacement', true, value), {});
  }
});
test('authorized readable notes remain editable and explicit clear is distinct from omission', () => {
  assert.equal(editableExpenseNote('Visible original'), 'Visible original');
  assert.deepEqual(expenseNotePayload('Visible original', true, 'Visible original'), {});
  assert.deepEqual(expenseNotePayload(' New readable note ', true, 'Visible original'), {notes:'New readable note'});
  assert.deepEqual(expenseNotePayload('', true, 'Visible original'), {notes:''});
  assert.deepEqual(expenseNotePayload('', true, null), {});
  assert.deepEqual(expenseNotePayload('', true, 'A refreshed readable note', false), {});
  assert.deepEqual(expenseNotePayload('new', false, undefined), {notes:'new'});
});
