import { UnlovableLandingPage } from '@repo/ui-web/components/unlovable-landing';

import { HeroPromptForm } from '@/features/landing/components/hero-prompt-form';
import { NavbarActions } from '@/shared/components/layout/navbar-actions';

const Page = () => (
  <UnlovableLandingPage actions={<NavbarActions />} heroSearchPanel={<HeroPromptForm />} />
);

export default Page;
