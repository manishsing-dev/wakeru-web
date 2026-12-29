'use client';

import React, { lazy, Suspense } from 'react';

const RouteLoadingView = lazy(() => import('@/components/common/RouteBoundaries').then(m => ({default:m.RouteLoadingView})));

function ImmediateLoading() {
  const block=(width:string,height:number)=> <div className="rounded animate-pulse motion-reduce:animate-none" style={{width,height,background:'var(--token-semantic-colors-surface-sunken)'}} />;
  return (
    <div role="status" aria-busy="true" aria-live="polite" aria-label="Loading Wakeru..." className="min-h-dvh w-full p-4" style={{background:'var(--token-semantic-colors-surface-background)'}}>
      <span className="sr-only">Loading Wakeru...</span>
      <div className="mx-auto max-w-6xl space-y-4">
        <div className="rounded-2xl border p-5 space-y-3" style={{background:'var(--token-semantic-colors-surface-raised)'}}>
          {block('28%',14)}{block('42%',26)}{block('58%',14)}
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {Array.from({length:4},(_,i)=><div key={i} className="rounded-2xl border p-5 space-y-3" style={{background:'var(--token-semantic-colors-surface-raised)'}}>{block('55%',12)}{block('45%',28)}{block('70%',12)}</div>)}
        </div>
        <div className="rounded-2xl border p-5 space-y-4" style={{background:'var(--token-semantic-colors-surface-raised)'}}>
          {block('40%',28)}{Array.from({length:4},(_,i)=><div key={i} className="flex items-center gap-3">{block('36px',36)}{block('30%',14)}{block('20%',14)}</div>)}
        </div>
      </div>
    </div>
  );
}

export default function RootLoading() {
  return <Suspense fallback={<ImmediateLoading />}><RouteLoadingView label="Loading Wakeru..." embedded={false} /></Suspense>;
}
