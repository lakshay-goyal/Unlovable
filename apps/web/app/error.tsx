'use client';

import { ContentLoadError } from '@/shared/components/content-load-error';

const ErrorPage = ({
  reset: handleRetry,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) => (
  <main className="bg-cream flex min-h-svh items-center">
    <ContentLoadError
      message="Something went wrong while loading. Please try again."
      onRetry={handleRetry}
    />
  </main>
);

export default ErrorPage;
