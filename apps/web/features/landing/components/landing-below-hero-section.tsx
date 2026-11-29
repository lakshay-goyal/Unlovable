'use client';

import { useEffect, useState } from 'react';

import { useAuthStatus } from '@repo/state-management';

import { ArchitectureApiSection } from './architecture-api-section';
import { ArchitectureLockedTeaser } from './architecture-locked-teaser';
import { CtaBandSection } from './cta-band-section';
import { FeaturesBentoSection } from './features-bento-section';
import { HowItWorksSection } from './how-it-works-section';
import { landingContainerClassName } from './landing-decor';
import { ProductScreensSection } from './product-screens-section';
import { ProjectHistorySection } from './project-history-section';
import { ShowcaseGallerySection } from './showcase-gallery-section';

const LandingBelowHeroSkeleton = () => (
  <div aria-busy="true" aria-label="Loading" className="py-20 sm:py-24" role="status">
    <div className={landingContainerClassName}>
      <div className="bg-paper shadow-soft ring-line grid overflow-hidden rounded-[36px] p-3 ring-1 lg:grid-cols-[1fr_1.15fr]">
        <div className="space-y-4 p-6 sm:p-10">
          <div className="bg-cream-deep h-7 w-36 animate-pulse rounded-full" />
          <div className="bg-cream-deep h-12 w-4/5 animate-pulse rounded-[18px]" />
          <div className="bg-cream-deep h-4 w-full animate-pulse rounded-full" />
          <div className="bg-cream-deep h-4 w-2/3 animate-pulse rounded-full" />
          <div className="flex gap-3 pt-4">
            <div className="bg-coral-soft h-11 w-32 animate-pulse rounded-full" />
            <div className="bg-cream-deep h-11 w-24 animate-pulse rounded-full" />
          </div>
        </div>
        <div className="bg-cream-deep min-h-[280px] animate-pulse rounded-[28px] sm:min-h-[360px]" />
      </div>
    </div>
  </div>
);

/**
 * Everything between the hero and the footer.
 * - Everyone: showcase, real product screens, features bento, how it works, CTA band.
 * - Authenticated: project history right after the hero, plus the live architecture + API
 *   reference before the CTA.
 * - Signed out: a locked architecture teaser in place of the full architecture.
 * Auth-dependent slots render only after mount (auth state lives client-side) and show a
 * skeleton while the status is still pending; public sections render immediately.
 */
export const LandingBelowHeroSection = () => {
  const authStatus = useAuthStatus();
  const [hasMounted, setHasMounted] = useState(false);

  useEffect(() => {
    setHasMounted(true);
  }, []);

  const isAuthResolved = hasMounted && authStatus !== 'pending';
  const isAuthenticated = isAuthResolved && authStatus === 'authenticated';

  let architectureSlot = <LandingBelowHeroSkeleton />;

  if (isAuthResolved) {
    architectureSlot = isAuthenticated ? <ArchitectureApiSection /> : <ArchitectureLockedTeaser />;
  }

  return (
    <div className="relative z-10">
      {isAuthenticated ? <ProjectHistorySection /> : null}
      <ShowcaseGallerySection />
      <ProductScreensSection />
      <FeaturesBentoSection />
      <HowItWorksSection />
      {architectureSlot}
      <CtaBandSection />
    </div>
  );
};
