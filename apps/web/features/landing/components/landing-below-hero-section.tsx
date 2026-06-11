'use client';

import { useAuthStatus } from '@repo/state-management';
import { useEffect, useState } from 'react';

import { ArchitectureApiSection } from './architecture-api-section';
import { ProjectHistorySection } from './project-history-section';

const LandingBelowHeroSkeleton = () => (
  <section className="relative z-10 mx-auto w-full max-w-[1110px] px-4 pt-8 pb-24">
    <div className="mx-auto max-w-[760px] text-center">
      <div className="mx-auto h-[220px] max-w-[640px] animate-pulse rounded-[18px] border border-[#e6e6e4] bg-white/70" />
    </div>
  </section>
);

export const LandingBelowHeroSection = () => {
  const authStatus = useAuthStatus();
  const [hasMounted, setHasMounted] = useState(false);

  useEffect(() => {
    setHasMounted(true);
  }, []);

  if (!hasMounted || authStatus === 'pending') {
    return <LandingBelowHeroSkeleton />;
  }

  if (authStatus === 'authenticated') {
    return <ProjectHistorySection />;
  }

  return <ArchitectureApiSection />;
};
