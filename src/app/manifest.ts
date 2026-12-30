import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Wakeru — Group Travel & Expense OS',
    short_name: 'Wakeru',
    description:
      'Plan group itineraries, split expenses in minor units, simplify settlements, and manage local trip bookings.',
    start_url: '/dashboard',
    scope: '/',
    display: 'standalone',
    display_override: ['window-controls-overlay', 'standalone'],
    orientation: 'portrait-primary',
    background_color: '#e6f5f0',
    theme_color: '#00856a',
    categories: ['travel', 'finance', 'productivity'],
    icons: [
      {
        src: '/brand/wakeru-icon-v1-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/brand/wakeru-icon-v1-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/brand/wakeru-maskable-v1-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
    shortcuts: [
      {
        name: 'Dashboard',
        short_name: 'Dashboard',
        url: '/dashboard',
        icons: [{ src: '/brand/wakeru-icon-v1-192.png', sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'My Trips',
        short_name: 'Trips',
        url: '/trips',
        icons: [{ src: '/brand/wakeru-icon-v1-192.png', sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'Add Expense',
        short_name: 'Add Expense',
        url: '/expenses/create',
        icons: [{ src: '/brand/wakeru-icon-v1-192.png', sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'Settlements',
        short_name: 'Settle Up',
        url: '/settlements',
        icons: [{ src: '/brand/wakeru-icon-v1-192.png', sizes: '192x192', type: 'image/png' }],
      },
    ],
  };
}
