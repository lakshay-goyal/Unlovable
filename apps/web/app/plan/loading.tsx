import { BuilderBackdrop } from '@/shared/components/layout/app-topbar';
import { PlanSkeleton } from '@/shared/components/loading-skeletons';

const Loading = () => (
  <main className="bg-cream text-ink relative isolate min-h-svh px-3 pt-3 pb-40 sm:px-4 sm:pb-32">
    <BuilderBackdrop />
    <PlanSkeleton />
  </main>
);

export default Loading;
