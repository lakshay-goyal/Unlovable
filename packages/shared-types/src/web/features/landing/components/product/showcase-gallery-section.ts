import type { AccentTone } from '../landing-decor';
import type { TechStack } from '@repo/utils/constants/generation/app';

/** A gallery card: a finished project with a preview image and the prompt that made it. */
export interface ShowcaseProject {
  slug: string;
  title: string;
  kind: string;
  url: string;
  prompt: string;
  techStack: TechStack;
  tone: AccentTone;
}
