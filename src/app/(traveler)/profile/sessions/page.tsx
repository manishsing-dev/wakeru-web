import type { Metadata } from 'next';
import React from 'react';
import { SessionsClient } from './SessionsClient';

export function generateMetadata(): Metadata {
  return {
    title: 'Active Sessions | Wakeru',
    description:
      'Review signed-in browsers and devices and revoke remote sessions safely.',
  };
}

export default function SessionsPage() {
  return <SessionsClient />;
}
