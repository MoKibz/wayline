import type { Metadata, Viewport } from 'next';
import { DM_Sans, Dancing_Script, Space_Grotesk } from 'next/font/google';
import './globals.css';

const dmSans = DM_Sans({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  variable: '--font-display',
  display: 'swap',
});

const dancingScript = Dancing_Script({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-script',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Wayline | Disruption-Aware London Transport Navigation',
  description:
    'Decision-first London public transport navigation with live TfL bus stop closure detection, station disruption recovery, and interactive 3D route visualisation.',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Wayline',
  },
  icons: {
    icon: [
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#0a0b0e' },
    { media: '(prefers-color-scheme: light)', color: '#f3f4f6' },
  ],
};

// Synchronous FOUC prevention script placed right after <meta name="color-scheme">
// Defaults cleanly to light mode unless the user explicitly chose dark or system
const colorSchemeInitScript = `
try {
  var stored = localStorage.getItem('color-scheme');
  var meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) meta.content = (stored === 'dark' || stored === 'light') ? stored : (stored === 'system' ? 'light dark' : 'light');
} catch (e) {}
`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en-GB"
      className={`${dmSans.variable} ${spaceGrotesk.variable} ${dancingScript.variable}`}
      suppressHydrationWarning
    >
      <head>
        <meta name="color-scheme" content="light" />
        <script
          dangerouslySetInnerHTML={{ __html: colorSchemeInitScript }}
        />
      </head>
      <body suppressHydrationWarning>
        {children}
        {/* Wayline opening launch overlay: runs synchronously on initial HTML paint, closes after 1.42s + wayline:ready */}
        <script src="/wayline-launch.js" data-mode="manual" />
      </body>
    </html>
  );
}
