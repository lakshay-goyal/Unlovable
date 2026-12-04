import { Skeleton } from '@repo/ui-web/components/primitives/skeleton';

import { AppTopbar } from './layout/app-topbar';

const SkeletonLines = () => (
  <div aria-hidden="true" className="space-y-3">
    <Skeleton className="bg-cream-deep h-4 w-11/12" />
    <Skeleton className="bg-cream-deep h-4 w-3/4" />
    <Skeleton className="bg-cream-deep h-4 w-1/2" />
  </div>
);

export const WebsiteSkeleton = () => (
  <main aria-busy="true" className="bg-cream min-h-svh px-5 py-6" role="status">
    <span className="sr-only">Loading page…</span>
    <div aria-hidden="true" className="mx-auto max-w-6xl space-y-16">
      <div className="flex items-center justify-between">
        <Skeleton className="bg-cream-deep h-9 w-36 rounded-full" />
        <Skeleton className="bg-coral-soft h-9 w-24 rounded-full" />
      </div>
      <div className="mx-auto max-w-2xl space-y-6 py-12 sm:py-20">
        <Skeleton className="bg-cream-deep mx-auto h-5 w-40 rounded-full" />
        <Skeleton className="bg-cream-deep h-14 w-full rounded-2xl sm:h-20" />
        <Skeleton className="bg-cream-deep mx-auto h-12 w-3/4 rounded-2xl" />
        <Skeleton className="bg-paper shadow-soft h-44 w-full rounded-[28px]" />
      </div>
      <div className="grid gap-5 sm:grid-cols-3">
        {[0, 1, 2].map((index) => (
          <Skeleton className="bg-cream-deep h-48 rounded-[28px]" key={index} />
        ))}
      </div>
    </div>
  </main>
);

export const PlanSkeleton = () => (
  <div aria-busy="true" className="mx-auto flex w-full max-w-[1120px] flex-col gap-6" role="status">
    <span className="sr-only">Loading your plan…</span>
    <AppTopbar section="Plan" />
    <div aria-hidden="true" className="space-y-4 py-6">
      <Skeleton className="bg-cream-deep h-5 w-40" />
      <Skeleton className="bg-cream-deep h-12 w-3/4 max-w-xl rounded-2xl" />
      <Skeleton className="bg-cream-deep h-4 w-2/3 max-w-lg" />
    </div>
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_260px]">
      <div className="space-y-5">
        {[0, 1, 2].map((index) => (
          <div className="border-line bg-paper space-y-6 rounded-[24px] border p-6" key={index}>
            <Skeleton aria-hidden="true" className="bg-cream-deep h-6 w-40" />
            <SkeletonLines />
          </div>
        ))}
      </div>
      <div className="border-line bg-paper h-fit space-y-6 rounded-[24px] border p-5">
        <Skeleton aria-hidden="true" className="bg-cream-deep h-6 w-32" />
        <SkeletonLines />
      </div>
    </div>
  </div>
);

export const EditorSkeleton = () => (
  <div aria-busy="true" className="bg-paper h-full w-full space-y-5 p-6" role="status">
    <span className="sr-only">Loading code editor…</span>
    <SkeletonLines />
    <SkeletonLines />
    <SkeletonLines />
  </div>
);

export const PlaygroundSkeleton = () => (
  <div
    aria-busy="true"
    className="mx-auto flex h-full w-full max-w-[1600px] flex-col gap-3"
    role="status"
  >
    <span className="sr-only">Loading your project…</span>
    <AppTopbar section="Playground" />
    <div aria-hidden="true" className="grid min-h-0 flex-1 gap-3 md:grid-cols-[1fr_2fr]">
      <div className="border-line bg-paper space-y-8 rounded-[24px] border p-5">
        <Skeleton className="bg-cream-deep h-8 w-36 rounded-full" />
        <SkeletonLines />
        <SkeletonLines />
      </div>
      <div className="border-line bg-paper hidden space-y-8 rounded-[24px] border p-5 md:block">
        <Skeleton className="bg-cream-deep h-9 w-48 rounded-full" />
        <SkeletonLines />
        <SkeletonLines />
      </div>
    </div>
  </div>
);
