import React from 'react';
import type { Metadata } from 'next';
import { FeedbackClient } from './FeedbackClient';

export const metadata: Metadata = {
  title: 'Send Feedback | Wakeru',
  description: 'Share bug reports, ideas, and feedback with the TripSplit team.',
};

export default function FeedbackPage() {
  return <FeedbackClient />;
}
