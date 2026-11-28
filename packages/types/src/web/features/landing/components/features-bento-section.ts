import type { ReactNode } from 'react';

export interface BentoCardProps {
  className: string;
  accent: string;
  titleLead: string;
  titleRest: string;
  description: string;
  wide?: boolean;
  children: ReactNode;
}
