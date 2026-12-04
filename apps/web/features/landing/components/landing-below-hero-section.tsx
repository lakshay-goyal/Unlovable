'use client';

import { useEffect, useState } from 'react';

import { useAuthStatus } from '@repo/client-state';

import { ArchitectureApiSection } from './architecture/architecture-api-section';
import { CtaBandSection } from './cta-band-section';
import { ProjectHistorySection } from './history/project-history-section';
import { FeaturesBentoSection } from './product/features-bento-section';
import { HowItWorksSection } from './product/how-it-works-section';
import { ProductScreensSection } from './product/product-screens-section';
import { ShowcaseGallerySection } from './product/showcase-gallery-section';

/**
 * Everything between the hero and the footer.
 * - Everyone: showcase, real product screens, features bento, how it works, the full
 *   architecture + API reference, and the CTA band.
 * - Authenticated: project history right after the hero.
 * Project history renders only after mount (auth state lives client-side); public sections
 * render immediately.
 */
export const LandingBelowHeroSection = () => {
  const authStatus = useAuthStatus();
  const [hasMounted, setHasMounted] = useState(false);

  useEffect(() => {
    setHasMounted(true);
  }, []);

  const isAuthResolved = hasMounted && authStatus !== 'pending';
  const isAuthenticated = isAuthResolved && authStatus === 'authenticated';

  return (
    <div className="relative z-10">
      {isAuthenticated ? <ProjectHistorySection /> : null}
      <ShowcaseGallerySection />
      <ProductScreensSection />
      <FeaturesBentoSection />
      <HowItWorksSection />
      <ArchitectureApiSection />
      <CtaBandSection />
    </div>
  );
};
