'use client';

import React, { lazy, Suspense } from 'react';

const RouteErrorView = lazy(() => import('@/components/common/RouteBoundaries').then(m => ({ default: m.RouteErrorView })));

export default function RootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <Suspense fallback={
      <main role="alert" className="min-h-dvh flex items-center justify-center p-4">
        <section className="rounded-2xl border p-6 max-w-lg w-full space-y-3" style={{background:'var(--token-semantic-colors-surface-raised)'}}>
          <h1 className="text-xl font-bold">Something went wrong</h1>
          <p>Wakeru could not display this page.</p>
          <button type="button" className="rounded-lg border p-2" onClick={reset}>Try again</button>
          <a className="pl-3 underline" href="/dashboard">Back to Dashboard</a>
        </section>
      </main>
    }>
      <RouteErrorView error={error} reset={reset} />
    </Suspense>
  );
}
