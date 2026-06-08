'use client';

import { SignupForm } from '@/features/auth/components/signup-form';
import { Navbar } from '@/shared/components/layout/navbar';

export default function SignupPage() {
  return (
    <>
      <Navbar />
      <div className="bg-muted flex min-h-[calc(100svh-7rem)] flex-col items-center justify-center gap-6 p-6 md:p-10">
        <div className="flex w-full max-w-sm flex-col gap-6">
          <SignupForm />
        </div>
      </div>
    </>
  );
}
