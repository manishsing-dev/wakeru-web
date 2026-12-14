import React from 'react';
import type { Metadata } from 'next';
import { RequestsClient } from './RequestsClient';

export const metadata: Metadata = {
  title: 'Requests & Invites | Wakeru',
  description: 'Review incoming trip invitations, join requests, and sent invites.',
};

export default function RequestsPage() {
  return <RequestsClient />;
}
