import type { ReactNode } from 'react';

export interface UnlovableNavbarProps {
  actions?: ReactNode;
  className?: string;
}

export type UnlovableLandingPageProps = UnlovableNavbarProps & {
  announcementAction?: ReactNode;
  belowHeroContent?: ReactNode;
  heroSearchPanel?: ReactNode;
};

export interface DecorItem {
  src: string;
  className: string;
  rotate: string;
}
