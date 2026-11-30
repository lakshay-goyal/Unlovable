'use client';

import { useCallback, useState } from 'react';

import { Skeleton } from '@repo/ui-web/components/primitives/skeleton';

export const PreviewFrame = ({ src }: { src: string }) => {
  const [isLoaded, setIsLoaded] = useState(false);
  const handleLoad = useCallback(() => setIsLoaded(true), []);

  return (
    <div className="relative min-h-0 flex-1">
      {!isLoaded ? (
        <div
          aria-busy="true"
          className="bg-paper absolute inset-0 space-y-6 overflow-hidden p-6"
          role="status"
        >
          <span className="sr-only">Loading app preview…</span>
          <div aria-hidden="true" className="space-y-6">
            <Skeleton className="bg-cream-deep h-8 w-1/3 rounded-full" />
            <Skeleton className="bg-cream-deep h-12 w-3/4 rounded-2xl" />
            <Skeleton className="bg-cream-deep h-4 w-1/2" />
            <Skeleton className="bg-cream-deep h-56 w-full rounded-2xl" />
          </div>
        </div>
      ) : null}
      <iframe
        className="h-full w-full border-0 bg-white"
        onLoad={handleLoad}
        sandbox="allow-forms allow-modals allow-popups allow-scripts allow-same-origin"
        src={src}
        title="Generated app preview"
      />
    </div>
  );
};
