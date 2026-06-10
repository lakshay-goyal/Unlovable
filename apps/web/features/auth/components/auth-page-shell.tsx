import { AuthDecorBackground } from './auth-ui';

import type { ReactNode } from 'react';

export function AuthPageShell({ children }: { children: ReactNode }) {
  return (
    <div className="relative min-h-svh overflow-hidden bg-[#FFF9F6]">
      <AuthDecorBackground />
      <div className="relative mx-auto flex min-h-svh w-full max-w-md flex-col px-6 py-8">
        {children}
      </div>
    </div>
  );
}
