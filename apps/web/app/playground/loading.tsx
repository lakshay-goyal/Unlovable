import { BuilderBackdrop } from '@/shared/components/layout/app-topbar';
import { PlaygroundSkeleton } from '@/shared/components/loading-skeletons';

const Loading = () => (
  <main className="bg-cream text-ink relative isolate h-svh overflow-hidden px-2 py-2 sm:px-3 sm:py-3">
    <BuilderBackdrop />
    <PlaygroundSkeleton />
  </main>
);

export default Loading;
