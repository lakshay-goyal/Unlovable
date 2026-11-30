import type { AccentTone } from '../landing-decor';

export interface ShowcaseProject {
  slug: string;
  title: string;
  kind: string;
  url: string;
  prompt: string;
  stack: string;
  tone: AccentTone;
}
