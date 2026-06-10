'use client';

import { SignupForm } from '@/features/auth/components/signup-form';
import { AuthPageShell } from '@/features/auth/components/auth-page-shell';

const SignupPage = () => (
  <AuthPageShell>
    <SignupForm />
  </AuthPageShell>
);

export default SignupPage;
