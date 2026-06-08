import './globals.css';

import { GeistSans } from 'geist/font/sans';

import type { Metadata } from 'next';

import { AuthStateSync } from '@/features/auth/components/auth-state-sync';

export const metadata: Metadata = {
  title: 'Unlovable',
  description: 'Authentication powered by the backend API service.',
};

const RootLayout = ({ children }: { children: React.ReactNode }) => (
  <html lang="en">
    <body className={GeistSans.className}>
      <AuthStateSync />
      {children}
    </body>
  </html>
);

export default RootLayout;
