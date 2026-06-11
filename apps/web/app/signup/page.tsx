'use client';

import { AuthPageShell } from '@/features/auth/components/auth-page-shell';
import { SignupForm } from '@/features/auth/components/signup-form';

const SignupPage = () => (
  <AuthPageShell>
    <SignupForm />
  </AuthPageShell>
);

export default SignupPage;
