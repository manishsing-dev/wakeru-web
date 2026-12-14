import React from 'react';
import type { Metadata } from 'next';
import { AppearanceClient } from './AppearanceClient';

export const metadata: Metadata = {
  title: 'Appearance Studio | Wakeru',
  description: 'Customize 14 theme presets, typography, glass surfaces, and wallpaper framing.',
};

export default function AppearancePage() {
  return <AppearanceClient />;
}
