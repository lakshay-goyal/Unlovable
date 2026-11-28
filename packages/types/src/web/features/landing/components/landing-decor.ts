import type { ReactNode } from 'react';

export type AccentTone = 'coral' | 'sky' | 'sun' | 'sage' | 'lilac' | 'blush';

export interface SectionIntroProps {
  eyebrow: string;
  title: ReactNode;
  description?: ReactNode;
  tone?: AccentTone;
  align?: 'center' | 'left';
  headingId?: string;
}

export interface DoodleProps {
  src: string;
  className: string;
  size?: number;
  rotate?: number;
}
