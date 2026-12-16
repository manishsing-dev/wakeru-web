import React from 'react';
import type { Metadata } from 'next';
import { SeasonalThemesAdminClient } from './SeasonalThemesAdminClient';

export const metadata: Metadata = {
  title: 'Seasonal Themes · Admin Appearance | Wakeru',
  description:
    'Manage Wakeru seasonal backdrops, wallpapers, schedules, desktop/mobile previews, publishing, and rollbacks.',
};

export default function AdminAppearancePage() {
  return <SeasonalThemesAdminClient />;
}
