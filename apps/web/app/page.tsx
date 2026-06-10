import { UnlovableLandingPage } from '@repo/ui-web/components/unlovable-landing';

import { HeroPromptForm } from '@/features/landing/components/hero-prompt-form';
import { LandingBelowHeroSection } from '@/features/landing/components/landing-below-hero-section';
import { NavbarActions } from '@/shared/components/layout/navbar-actions';

const Page = () => (
  <UnlovableLandingPage
    actions={<NavbarActions />}
    belowHeroContent={<LandingBelowHeroSection />}
    heroSearchPanel={<HeroPromptForm />}
  />
);

export default Page;
