import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
import { AppProviders } from './providers';

export const metadata: Metadata = {
  title: 'Shop Bot — Omnichannel Auto-Reply & Inventory AI',
  description:
    'Omnichannel Auto-Reply & Inventory AI operations console for Messenger, Instagram, and Telegram.',
  openGraph: {
    title: 'Shop Bot — Omnichannel Auto-Reply & Inventory AI',
    description:
      'Omnichannel Auto-Reply & Inventory AI operations console for Messenger, Instagram, and Telegram.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // Browser extensions (for example Grammarly) add attributes to <html>/<body> before hydration.
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600;700&family=Noto+Sans+Khmer:wght@400;500;600&family=Red+Hat+Mono:wght@400;500;600&family=Wix+Madefor+Display:wght@500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body
        suppressHydrationWarning
        className="bg-dark-surface text-dark-on-surface font-body antialiased selection:bg-dark-primary-container selection:text-dark-on-primary-container">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
