import type { Metadata } from 'next';
import React from 'react';
import { InvitationsClient } from './InvitationsClient';

export function generateMetadata(): Metadata {
  return {
    title: 'Trip Invitations | Wakeru',
    description:
      'Accept or decline pending trip invitations from your friends and travel organizers.',
  };
}

export default function InvitationsPage() {
  return <InvitationsClient />;
}
