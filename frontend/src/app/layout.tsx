import type { Metadata, Viewport } from 'next';
import { Bricolage_Grotesque, Fraunces, Inter } from 'next/font/google';
import { QueryProvider } from '@/lib/query-client';
import './globals.css';
import './brand.css';
import './journey.css';
import './hero.css';

const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-inter',
  weight: ['400', '500', '600'],
});

const bricolage = Bricolage_Grotesque({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-bricolage',
  weight: ['700', '800'],
});

const editorial = Fraunces({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-editorial',
  weight: ['600', '700'],
});

export const metadata: Metadata = {
  title: {
    default: 'AgriTech — From the land to the market',
    template: '%s — AgriTech',
  },
  description:
    "From the land to the market. One platform for Sri Lanka's farmers, buyers, drivers and warehouses.",
  icons: { icon: '/assets/agritech-logo.png' },
  robots: { index: true, follow: true },
};

// The nonce-based CSP in src/proxy.ts must be applied while the HTML is
// rendered. Prerendered pages would ship script tags without the request nonce
// and would be blocked by the strict-dynamic policy.
export const dynamic = 'force-dynamic';

export const viewport: Viewport = {
  themeColor: '#093B18',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${bricolage.variable} ${editorial.variable}`}
      data-scroll-behavior="smooth"
    >
      <body>
        <QueryProvider>{children}</QueryProvider>
      </body>
    </html>
  );
}
