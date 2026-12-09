import type { Metadata, Viewport } from 'next';
import { Bebas_Neue, DM_Mono, Inter } from 'next/font/google';
import { AuthProvider } from '@/components/providers/auth-provider';
import { QueryProvider } from '@/components/providers/query-provider';
import { themeScript } from '@/lib/theme';
import './globals.css';

// Downloaded at build time and served by the app itself (no request to Google from the browser).
const sans = Inter({ subsets: ['latin'], variable: '--font-sans' });
const display = Bebas_Neue({ subsets: ['latin'], weight: '400', variable: '--font-display' });
const mono = DM_Mono({ subsets: ['latin'], weight: ['400', '500'], variable: '--font-mono' });

export const metadata: Metadata = { title: '__APP_NAME__' };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // The theme script sets class="dark" before React loads, so React must not complain about it.
    <html lang="en" className={`${sans.variable} ${display.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <QueryProvider>
          <AuthProvider>{children}</AuthProvider>
        </QueryProvider>
      </body>
    </html>
  );
}
