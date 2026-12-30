import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement, type PropsWithChildren } from 'react';
import ts from 'typescript';

const requireModule = createRequire(import.meta.url);
const source = readFileSync(new URL('../../src/app/(traveler)/expenses/[id]/ExpenseDetailsClient.tsx', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 }
});
const fixture = {
  _id: 'expense-a', title: 'Synthetic train', paidBy: 'payer-alias', paidByName: 'Alice Traveler',
  amountLocal: 600, localCurrency: 'INR', date: '2026-12-01', tripId: 'trip-a', splitMethod: 'equal',
  splits: [
    { userId: 'payer-alias', displayName: 'Alice Traveler', amountLocal: 200, isPaid: false },
    { userId: 'bob', displayName: 'Bob Traveler', amountLocal: 200, isPaid: false },
    { userId: 'cara', displayName: 'Cara Traveler', amountLocal: 200, isPaid: false }
  ]
};
type User = { _id: string; id?: string; firebaseUid?: string };
function render(user: User, expenseOverrides = {}) {
  const exports: Record<string, React.ComponentType<{expenseId: string}>> = {};
  const generic = ({ children }: PropsWithChildren) => children ?? null;
  const Button = ({ children, variant, ...props }: PropsWithChildren<{ variant?: string; 'aria-label'?: string }>) =>
    createElement('button', { 'data-variant': variant, 'aria-label': props['aria-label'] }, children);
  const GlassCard = ({ children, variant }: PropsWithChildren<{ variant: string }>) =>
    createElement('section', { 'data-variant': variant }, children);
  const Badge = ({ children, label }: PropsWithChildren<{ label?: string }>) => label ?? children;
  const state = { isPending: false, mutate: () => { throw new Error('Unexpected mutation'); } };
  const mocks: Record<string, unknown> = {
    react: { ...requireModule('react'), useMemo: (fn: () => unknown) => fn(), useState: (val: unknown) => [val, () => {}] },
    'next/navigation': { useRouter: () => ({ push: () => { throw new Error('Unexpected navigation'); } }) },
    '@tanstack/react-query': { useMutation: () => state, useQuery: () => ({ data: {}, refetch: () => {} }), useQueryClient: () => ({}) },
    '@/features/auth/AuthContext': { useAuth: () => ({ user, isAuthenticated: true, isInitialized: true }) },
    '@/hooks/useExpenses': new Proxy({}, { get: (_, key) => key === 'useExpense' ? () => ({ data: { ...fixture, ...expenseOverrides } }) : () => state }),
    '@/hooks/queryKeys': { queryKeys: { expenses: { corrections: () => [] } } },
    '@/lib/formatters': { formatCurrency: (amount: number) => String(amount), formatDate: () => 'Dec 1', getCategoryMeta: () => ({ label: 'Transport' }), getInitials: () => 'AT' },
    '@/lib/expenseNoteDisplay': { getExpenseNoteDisplay: () => null },
    '@/design-system/components/Button': { Button },
    '@/design-system/components/Badge': { Badge },
    '@/design-system/components/GlassCard': { GlassCard },
    '@/design-system/components/Modal': { Modal: () => null },
  };
  const components = new Proxy({}, { get: () => generic });
  runInNewContext(outputText, { exports, require: (id: string) => mocks[id] ?? (id.startsWith('react') ? requireModule(id) : components) });
  return renderToStaticMarkup(createElement(exports.ExpenseDetailsClient, { expenseId: 'expense-a' }));
}
test('payer aliases only get one target-specific control per unpaid other participant', () => {
  const html = render({ _id: 'payer', firebaseUid: 'payer-alias' });
  assert.equal((html.match(/>Mark Paid</g) ?? []).length, 2);
  assert.match(html, /aria-label="Mark Bob Traveler as paid"/);
  assert.match(html, /aria-label="Mark Cara Traveler as paid"/);
  assert.doesNotMatch(html, /Mark Alice Traveler as paid|Settle share|Settle Your Share Now/);
});
test('receiver has one settlement link only; unrelated owner cannot confirm a split', () => {
  const html = render({ _id: 'bob' });
  assert.equal((html.match(/>Settle share</g) ?? []).length, 1);
  assert.doesNotMatch(html, /Mark Paid|Settle Your Share Now/);
  assert.doesNotMatch(render({_id:'record-owner'}, { createdBy:'record-owner' }), /Mark Paid|Settle share/);
});
test('paid and unresolved targets have no payer confirmation control', () => {
  const html = render({ _id: 'payer-alias' }, { splits: [{displayName:'Unknown', isPaid:false}, { userId:'bob', isPaid:true }] });
  assert.doesNotMatch(html, /Mark Paid|Settle share/);
  assert.match(html, /Paid/);
});
test('management remains visible and destructive action distinct; protected correction deduplicated', () => {
  const payer = { _id: 'payer-alias' };
  const html = render(payer);
  assert.match(html, /data-variant="primary">Edit/);
  assert.match(html, /data-variant="outline">Archive/);
  assert.match(html, /data-variant="danger">Delete/);
  const archived = render(payer, {isArchived:true});
  assert.match(archived, />Unarchive/);
  assert.doesNotMatch(archived, />Edit<|>Archive</);
  const protectedHtml = render(payer, {isSettled:true, splits:[]});
  assert.equal((protectedHtml.match(/>Request correction</g) ?? []).length, 1);
  assert.doesNotMatch(protectedHtml, />Edit<|>Delete</);
});
test('workspace uses full width and opaque summary, no decorative expense hero photo', () => {
  const html = render({ _id: 'payer-alias' });
  assert.match(html, /data-expense-details-workspace="true"|data-expense-details-workspace=""/);
  assert.match(html, /w-full min-w-0 space-y-4/);
  assert.match(html, /xl:col-span-7 2xl:col-span-8/);
  assert.match(html, /xl:col-span-5 2xl:col-span-4/);
  assert.match(html, /data-variant="solid"/);
  assert.doesNotMatch(html, /max-w-5xl|<img/);
});
