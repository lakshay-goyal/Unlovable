'use client';

import { FlameIcon } from 'lucide-react';
import Link from 'next/link';

import { SignupForm } from '@/shared/components/signup-form';

const SignupPage = () => (
  <main
    className="relative flex min-h-svh flex-col items-center justify-center overflow-hidden px-4 py-10"
    style={{ backgroundColor: '#f7f7f6', color: '#2b2b2b' }}
  >
    <AuthGrid />
    <div className="relative z-10 flex w-full max-w-[420px] flex-col gap-6">
      <Link href="/" className="flex items-center gap-2 self-center text-xl font-semibold">
        <FlameIcon className="size-6 fill-[#ff4b0a] text-[#ff4b0a]" aria-hidden="true" />
        <span>Unlovable</span>
      </Link>
      <SignupForm />
    </div>
  </main>
);

const AuthGrid = () => (
  <div
    className="pointer-events-none absolute inset-0"
    style={{
      backgroundImage:
        'linear-gradient(to right, rgba(226,226,224,0.9) 1px, transparent 1px), linear-gradient(to bottom, rgba(226,226,224,0.9) 1px, transparent 1px)',
      backgroundPosition: 'center top',
      backgroundSize: '101px 101px',
    }}
  >
    <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(247,247,246,0)_0,rgba(247,247,246,0)_30%,rgba(247,247,246,0.82)_60%,rgba(247,247,246,1)_85%)]" />
  </div>
);

export default SignupPage;
