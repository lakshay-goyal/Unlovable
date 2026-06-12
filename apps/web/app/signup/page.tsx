'use client';

import Link from 'next/link';

import { SignupForm } from '@/shared/components/signup-form';

const SignupPage = () => (
  <div className="flex min-h-svh flex-col items-center justify-center gap-6 bg-muted p-6 md:p-10">
    <div className="flex w-full max-w-sm flex-col gap-6">
      <Link href="/" className="flex items-center gap-2 self-center font-semibold">
        <div className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
          <svg aria-hidden viewBox="0 0 24 24" fill="none" className="size-4">
            <path
              d="M12 2C10.5 6.5 7 9 4 10c3 1 5.5 3.5 6.5 7 1-3.5 3.5-6 6.5-7-3-1-6.5-3.5-8-8Z"
              fill="currentColor"
            />
          </svg>
        </div>
        Unlovable
      </Link>
      <SignupForm />
    </div>
  </div>
);

export default SignupPage;
