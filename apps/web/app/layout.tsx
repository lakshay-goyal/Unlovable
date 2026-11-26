import './globals.css';

import { GeistMono } from 'geist/font/mono';
import { GeistSans } from 'geist/font/sans';
import { Instrument_Serif } from 'next/font/google';

import type { Metadata } from 'next';

import { AuthStateSync } from '@/features/auth/components/auth-state-sync';

const instrumentSerif = Instrument_Serif({
  subsets: ['latin'],
  weight: '400',
  style: ['normal', 'italic'],
  variable: '--font-instrument-serif',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Unlovable — build apps by chatting with AI',
  description:
    'Describe what you want to build and watch Unlovable plan, code and preview it live.',
};

const RootLayout = ({ children }: { children: React.ReactNode }) => (
  <html
    lang="en"
    className={`${GeistSans.variable} ${GeistMono.variable} ${instrumentSerif.variable}`}
  >
    <body className={`${GeistSans.className} bg-cream text-ink antialiased`}>
      <AuthStateSync />
      {children}
    </body>
  </html>
);

export default RootLayout;
