'use client';

import React, { lazy, Suspense } from 'react';

const RouteNotFoundView = lazy(() => import('@/components/common/RouteBoundaries').then(m => ({default:m.RouteNotFoundView})));

export default function RootNotFound() {
  return <Suspense fallback={
    <main className="min-h-dvh flex items-center justify-center p-4">
      <section className="w-full max-w-md rounded-2xl border p-6 text-center space-y-4" style={{background:'var(--token-semantic-colors-surface-raised)'}}>
        <p>404 · Not Found</p><h1 className="text-xl font-bold">Page not found</h1>
        <p>The page or resource you requested does not exist or may have moved.</p>
        <nav className="flex flex-wrap gap-3 justify-center"><a className="underline" href="/dashboard">Back to Dashboard</a><button type="button" className="underline" onClick={()=>window.history.back()}>Go Back</button><a className="underline" href="/login">Sign In</a></nav>
      </section>
    </main>
  }><RouteNotFoundView /></Suspense>;
}
