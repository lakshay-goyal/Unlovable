import { FlameIcon } from 'lucide-react';
import Link from 'next/link';

import { UnlovableFooter } from '@repo/ui-web/components/landing/unlovable-footer';
import { unlovableLandingConfig } from '@repo/utils/constants';

import type { Metadata } from 'next';

import { ApiReferenceSection } from '@/features/landing/components/api-reference/api-reference-section';
import { NavbarActions } from '@/shared/components/layout/navbar-actions';

const { brand } = unlovableLandingConfig;

export const metadata: Metadata = {
  title: `Developer API reference — ${brand.name}`,
  description:
    'Every endpoint exposed by the Unlovable platform — authentication, planning, code generation, realtime streaming and sandbox control — generated from the OpenAPI specification.',
};

const DocsPage = () => (
  <div className="bg-cream text-ink selection:bg-coral-soft relative min-h-screen overflow-x-clip">
    <header className="sticky top-0 z-50 w-full px-3 pt-3 sm:px-4">
      <div className="bg-paper/85 shadow-soft relative mx-auto flex h-14 w-full max-w-[1080px] items-center justify-between gap-3 rounded-full border border-white/80 pr-2 pl-2.5 backdrop-blur-xl backdrop-saturate-150 sm:pl-3">
        <Link
          aria-label={`${brand.name} home`}
          className="focus-visible:shadow-glow inline-flex items-center gap-2 rounded-full pr-2 outline-none"
          href="/"
        >
          <span className="bg-coral flex size-9 -rotate-6 items-center justify-center rounded-[12px] text-white shadow-[inset_0_-2px_0_rgb(0_0_0/0.12)]">
            <FlameIcon aria-hidden="true" className="fill-sun size-5 text-white" />
          </span>
          <span className="font-display text-ink text-[26px] leading-none tracking-tight">
            {brand.name}
          </span>
        </Link>
        <div className="flex items-center gap-1.5 sm:gap-2">
          <NavbarActions />
        </div>
      </div>
    </header>

    <main className="relative mx-auto w-full max-w-[1180px] px-4 pb-24 sm:px-6">
      <ApiReferenceSection />
    </main>

    <UnlovableFooter />
  </div>
);

export default DocsPage;
