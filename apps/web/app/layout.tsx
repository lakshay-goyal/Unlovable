import './globals.css';
import type { Metadata } from 'next';
import { GeistSans } from 'geist/font/sans';
import { AuthStateSync } from '@/features/auth/components/auth-state-sync';

export const metadata: Metadata = {
  title: 'Unlovable',
  description: 'Authentication powered by the backend API service.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className={GeistSans.className}>
        <AuthStateSync />
        {children}
      </body>
    </html>
  );
}
