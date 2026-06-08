import { UnlovableLandingPage } from '@repo/ui-web/components/unlovable-landing';

import { HeroPromptForm } from '@/features/landing/components/hero-prompt-form';
import { NavbarActions } from '@/shared/components/layout/navbar-actions';

export default async function Page() {
  return (
    <UnlovableLandingPage
      actions={<NavbarActions />}
      heroSearchPanel={<HeroPromptForm />}
    />
  );
}
