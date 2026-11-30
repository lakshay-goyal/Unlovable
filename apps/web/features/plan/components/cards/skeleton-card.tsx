import { SparklesIcon } from 'lucide-react';

import { cn } from '@repo/ui-web/lib/utils';

const shimmerLineClassName =
  'animate-shimmer block h-2.5 rounded-full bg-[linear-gradient(90deg,var(--color-cream-deep)_0%,var(--color-paper)_50%,var(--color-cream-deep)_100%)] bg-[length:200%_100%]';

export const SkeletonCard = ({ label }: { label: string }) => (
  <div className="border-line bg-paper/70 rounded-[24px] border border-dashed p-5" role="status">
    <p className="text-ink-soft flex items-center gap-2 text-sm">
      <SparklesIcon className="text-coral size-4 shrink-0 animate-pulse" aria-hidden="true" />
      {label}
    </p>
    <div className="mt-4 grid gap-2.5" aria-hidden="true">
      <span className={cn(shimmerLineClassName, 'w-11/12')} />
      <span className={cn(shimmerLineClassName, 'w-3/4')} />
      <span className={cn(shimmerLineClassName, 'w-1/2')} />
    </div>
  </div>
);
