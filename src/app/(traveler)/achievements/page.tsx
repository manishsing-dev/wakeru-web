import React from 'react';
import type { Metadata } from 'next';
import { AchievementsClient } from './AchievementsClient';

export const metadata: Metadata = {
  title: 'Achievements | Wakeru',
  description: 'Track travel and expense settlement milestones and badges.',
};

export default function AchievementsPage() {
  return <AchievementsClient />;
}
