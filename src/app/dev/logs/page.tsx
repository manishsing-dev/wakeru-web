import React from 'react';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { DevLogsClient } from './DevLogsClient';

export const metadata: Metadata = {
  title: 'Developer Diagnostics | Wakeru',
  description: 'Runtime diagnostics for development and staging verification.',
};

export default function DevLogsPage() {
  if (process.env.NODE_ENV === 'production') {
    notFound();
  }

  return <DevLogsClient />;
}
