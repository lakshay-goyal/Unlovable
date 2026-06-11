'use client';

import { AuthPageShell } from '@/features/auth/components/auth-page-shell';
import { LoginForm } from '@/features/auth/components/login-form';

const LoginPage = () => (
  <AuthPageShell>
    <LoginForm />
  </AuthPageShell>
);

export default LoginPage;
