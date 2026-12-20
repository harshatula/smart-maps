import type { Metadata, Viewport } from 'next';
import { DM_Mono, DM_Sans } from 'next/font/google';
import 'leaflet/dist/leaflet.css';
import './globals.css';
import { ToastProvider } from '@/components/ToastProvider';

const dmSans = DM_Sans({
  subsets: ['latin'],
  variable: '--font-dm-sans',
  display: 'swap',
});

const dmMono = DM_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-dm-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Smart Maps — Directions & Weather Along the Route',
  description:
    'Satellite-first directions map showing live arrival-hour weather color-coded directly along your route, powered by OSRM, Open-Meteo, and RainViewer.',
  applicationName: 'Smart Maps',
  keywords: ['Smart Maps', 'directions', 'weather along route', 'satellite map', 'rain radar'],
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0b0e13',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${dmSans.variable} ${dmMono.variable} dark`}>
      <body className="font-sans antialiased bg-canvas text-ink selection:bg-route/30 selection:text-white">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
