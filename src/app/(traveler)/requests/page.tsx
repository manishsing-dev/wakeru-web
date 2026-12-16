import React from 'react';
import type { Metadata } from 'next';
import { InvitationsClient } from '../invitations/InvitationsClient';

export const metadata: Metadata = {
  title: 'Invitations & Requests | Wakeru',
  description: 'Review incoming trip invitations, join requests, and sent invites.',
};

export default function RequestsPage() {
  return <InvitationsClient initialTab="join_requests" />;
}
