'use client';

import React, { type ReactNode } from 'react';
import { WakeruBrandMark } from '@/components/common/WakeruBrandMark';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Card } from '@/design-system/components/Card';
import { Skeleton } from '@/design-system/components/Feedback';

export function McpReviewFrame({ kind, title, headingId, account, children, wide = false }: {
  kind: 'connection' | 'action';
  title: string;
  headingId?: string;
  account?: string;
  children: ReactNode;
  wide?: boolean;
}) {
  const connection = kind === 'connection';
  return (
    <main className={`mx-auto w-full min-w-0 space-y-4 px-3 py-4 sm:px-6 sm:py-7 ${wide ? 'max-w-6xl' : 'max-w-3xl'}`}
      style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
      <Card variant="outlined" padding="md" className="space-y-4 [overflow-wrap:anywhere]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
          <div className="flex min-w-0 items-center gap-2">
            <WakeruBrandMark size={36} />
            <div>
              <p className="text-base font-bold leading-tight">Wakeru</p>
              <p className="text-xs" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>Travel &amp; expense</p>
            </div>
          </div>
          <Badge variant="secondary" size="sm"><AppIcon name="shield-check" size={13} /> {connection ? 'AI connection' : 'Action review'}</Badge>
        </div>
        <div className="space-y-2">
          <h1 id={headingId} className="text-xl font-bold tracking-tight sm:text-2xl">{title}</h1>
          <p className="text-sm leading-relaxed" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
            {connection ? 'Choose what this AI client can access. You stay in control of permissions.' : 'Review the exact requested changes before deciding. Approving records your decision; execution is verified separately.'}
          </p>
          {account ? <p className="text-xs leading-relaxed" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>Signed in as <strong style={{ color: 'var(--token-semantic-colors-text-primary)' }}>{account}</strong></p> : null}
        </div>
      </Card>
      {children}
    </main>
  );
}

export function McpReviewLoading({ kind }: { kind: 'connection' | 'action' }) {
  return <McpReviewFrame kind={kind} title={kind === 'connection' ? 'Connect AI Client to Wakeru' : 'Confirm AI Action'} wide={kind === 'connection'}>
    <Card variant="outlined" padding="md" role="status" aria-busy="true" className="space-y-3">
      <p className="text-sm" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>Checking your access…</p>
      <Skeleton height={64} />
      <Skeleton height={112} />
    </Card>
  </McpReviewFrame>;
}

export function McpReviewError({ message }: { message: string }) {
  return <div className="flex items-start gap-2 rounded-xl border p-3 text-sm font-medium [overflow-wrap:anywhere]" style={{
    borderColor: 'var(--token-semantic-colors-feedback-danger-border)',
    backgroundColor: 'var(--token-semantic-colors-feedback-danger-background)',
    color: 'var(--token-semantic-colors-feedback-danger-text)',
  }}><span className="mt-0.5 shrink-0" aria-hidden="true"><AppIcon name="alert-circle" size={17} /></span><span>{message}</span></div>;
}
