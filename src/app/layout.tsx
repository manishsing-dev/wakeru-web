import type { Metadata, Viewport } from 'next';
import {
  Bricolage_Grotesque,
  IBM_Plex_Mono,
  Instrument_Sans,
  Inter,
} from 'next/font/google';
import Script from 'next/script';
import './globals.css';
import './workspace-hero.css';
import { themePresets } from '@/design-system/tokens/generated';
import {
  DEFAULT_LANDING_ACCENT,
  LANDING_ACCENTS,
} from '@/features/appearance/landingAccents';
import {
  DEFAULT_DESCRIPTION,
  SEO_KEYWORDS,
  SITE_NAME,
  SITE_URL,
} from '@/lib/seo';
import { AppProviders } from './providers';

const displayFont = Bricolage_Grotesque({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-loaded-display',
});

const bodyFont = Instrument_Sans({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-loaded-body',
});

const monoFont = IBM_Plex_Mono({
  weight: ['400', '500', '600'],
  subsets: ['latin'],
  display: 'swap',
  preload: false,
  variable: '--font-loaded-mono',
});

const sansFont = Inter({
  subsets: ['latin'],
  display: 'swap',
  preload: false,
  variable: '--font-loaded-sans',
});

const darkPresetsList = [
  'dark',
  'midnight',
  'obsidian',
  'emerald',
  'amethyst',
  'retreat-dark',
];

const landingAccentInitData = Object.fromEntries(
  LANDING_ACCENTS.map(({ key, primary, hover, foreground }) => [
    key,
    { primary, hover, foreground },
  ]),
);

const themeInitScript = `try{
var root=document.documentElement;
var m=localStorage.getItem('themeMode')||'system';
var p=localStorage.getItem('themePreset')||localStorage.getItem('wakeru-theme-preset');
var a=${JSON.stringify(themePresets)};
var d=${JSON.stringify(darkPresetsList)};
var sysDark=window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches;
if(m==='system'&&(!p||p==='light'||p==='dark')){p=sysDark?'dark':'light';}
if(!a.includes(p)){p=sysDark?'dark':'light';}
root.dataset.theme=p;
root.style.colorScheme=d.includes(p)?'dark':'light';
var cs=localStorage.getItem('cardSurfaceStyle')||localStorage.getItem('cardStyle');
if(cs){root.dataset.cardStyle=cs;}
var fp=localStorage.getItem('fontPreset');
if(fp){root.dataset.fontPreset=fp;}
var landingAccents=${JSON.stringify(landingAccentInitData)};
var accentKey=localStorage.getItem('landingAccent')||'${DEFAULT_LANDING_ACCENT}';
if(!landingAccents[accentKey]){accentKey='${DEFAULT_LANDING_ACCENT}';}
var accent=landingAccents[accentKey];
root.dataset.landingAccent=accentKey;
root.style.setProperty('--landing-accent-primary',accent.primary);
root.style.setProperty('--landing-accent-hover',accent.hover);
root.style.setProperty('--landing-accent-foreground',accent.foreground);
}catch{}`;

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#e6f5f0' },
    { media: '(prefers-color-scheme: dark)', color: '#0c1420' },
  ],
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'Wakeru — Group Travel Splitting, Direct Hotel Bookings & Travel OS',
    template: '%s | Wakeru',
  },
  description: DEFAULT_DESCRIPTION,
  applicationName: SITE_NAME,
  keywords: SEO_KEYWORDS,
  authors: [{ name: 'Wakeru', url: SITE_URL }],
  creator: 'Wakeru',
  publisher: 'Wakeru',
  alternates: {
    canonical: '/',
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-snippet': -1,
      'max-image-preview': 'large',
      'max-video-preview': -1,
    },
  },
  openGraph: {
    title: 'Wakeru — Split Travel Bills, Book Hotels Directly & Explore',
    description: DEFAULT_DESCRIPTION,
    url: SITE_URL,
    siteName: SITE_NAME,
    type: 'website',
    locale: 'en_IN',
    images: [
      {
        url: '/opengraph-image',
        width: 1200,
        height: 630,
        alt: 'Wakeru — Wanderlust Travel & Expense OS',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Wakeru — Group Travel & Direct Stay OS',
    description: DEFAULT_DESCRIPTION,
    images: ['/opengraph-image'],
  },
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Wakeru',
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: [
      { url: '/brand/wakeru-favicon-v1.ico' },
      { url: '/brand/wakeru-icon-v1-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/brand/wakeru-icon-v1-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/brand/wakeru-apple-v1-180.png', sizes: '180x180', type: 'image/png' }],
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      data-theme="light"
      className={`${displayFont.variable} ${bodyFont.variable} ${monoFont.variable} ${sansFont.variable}`}
      suppressHydrationWarning
    >
      <head>
        <meta name="color-scheme" content="light dark" />
        <Script id="theme-init" strategy="beforeInteractive">
          {themeInitScript}
        </Script>
      </head>
      <body className="antialiased min-h-dvh">
        <AppProviders>
          <div className="min-h-dvh flex flex-col">{children}</div>
        </AppProviders>
      </body>
    </html>
  );
}
