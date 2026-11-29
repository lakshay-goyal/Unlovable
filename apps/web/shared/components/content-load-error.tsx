'use client';

import Link from 'next/link';

export const ContentLoadError = ({
  message,
  onRetry: handleRetry,
}: {
  message: string;
  onRetry: () => void;
}) => (
  <div className="mx-auto flex min-h-80 w-full max-w-lg items-center justify-center p-6">
    <div className="border-line bg-paper shadow-soft w-full rounded-[24px] border p-8 text-center">
      <h1 className="font-display text-ink text-3xl">Unable to load this page</h1>
      <p className="text-ink-soft mt-3 text-sm" role="alert">
        {message}
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button
          className="bg-coral hover:bg-coral-deep focus-visible:shadow-glow h-10 rounded-full px-5 text-sm font-medium text-white focus-visible:outline-none"
          onClick={handleRetry}
          type="button"
        >
          Try again
        </button>
        <Link className="text-ink-soft inline-flex h-10 items-center px-3 text-sm" href="/">
          Go home
        </Link>
      </div>
    </div>
  </div>
);
