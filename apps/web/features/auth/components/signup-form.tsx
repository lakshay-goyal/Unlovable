import { authClient } from '@repo/auth/client';
import { Button } from '@repo/ui-web/components/button';
import { cn } from '@repo/ui-web/lib/utils';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useState } from 'react';

import { getAuthCallbackURL } from '../utils/auth-callback-url';

import {
  AuthBrandMark,
  AuthDivider,
  AuthLegalFooter,
  GitHubIcon,
  GoogleIcon,
  LockIcon,
  MailIcon,
  PersonIcon,
} from './auth-ui';

export const SignupForm = ({ className, ...props }: React.ComponentProps<'div'>) => {
  const router = useRouter();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);
  const [pendingProvider, setPendingProvider] = useState<'google' | 'github' | null>(null);

  const handleSubmit = useCallback(
    async (event: React.SyntheticEvent<HTMLFormElement>) => {
      event.preventDefault();
      setErrorMessage(null);

      const formData = new FormData(event.currentTarget);
      const nameValue = formData.get('name');
      const name = typeof nameValue === 'string' ? nameValue : '';
      const emailValue = formData.get('email');
      const email = typeof emailValue === 'string' ? emailValue : '';
      const passwordValue = formData.get('password');
      const password = typeof passwordValue === 'string' ? passwordValue : '';
      const confirmPasswordValue = formData.get('confirm-password');
      const confirmPassword = typeof confirmPasswordValue === 'string' ? confirmPasswordValue : '';

      if (password !== confirmPassword) {
        setErrorMessage('Passwords do not match.');
        return;
      }

      setIsPending(true);

      const { error } = await authClient.signUp.email({
        name,
        email,
        password,
      });

      setIsPending(false);

      if (error) {
        setErrorMessage(error.message ?? 'Unable to create your account.');
        return;
      }

      router.push('/');
      router.refresh();
    },
    [router]
  );

  const handleSocialSignIn = useCallback(async (provider: 'google' | 'github') => {
    setErrorMessage(null);
    setPendingProvider(provider);

    const { error } = await authClient.signIn.social({
      provider,
      callbackURL: getAuthCallbackURL('/'),
    });

    setPendingProvider(null);

    if (error) {
      setErrorMessage(
        error.message ?? `${provider === 'google' ? 'Google' : 'GitHub'} sign-up failed.`
      );
    }
  }, []);

  const handleGitHubClick = useCallback(() => {
    void handleSocialSignIn('github');
  }, [handleSocialSignIn]);

  const handleGoogleClick = useCallback(() => {
    void handleSocialSignIn('google');
  }, [handleSocialSignIn]);

  const handleSubmitForm = useCallback(
    (event: React.SyntheticEvent<HTMLFormElement>) => {
      void handleSubmit(event);
    },
    [handleSubmit]
  );

  return (
    <div className={cn('flex flex-col gap-6', className)} {...props}>
      <div className="flex flex-col items-center gap-3 text-center">
        <AuthBrandMark />
        <h1 className="text-[34px] font-bold text-[#15130F]">Create account</h1>
        <p className="max-w-[300px] text-[17px] leading-6 text-[#6B625C]">
          Create your account and start building in seconds.
        </p>
      </div>

      <div className="rounded-[24px] border border-[#EAD7CA] bg-white p-5 shadow-sm">
        <form className="flex flex-col gap-5" onSubmit={handleSubmitForm}>
          <label className="flex flex-col gap-2">
            <span className="text-[15px] font-semibold text-[#15130F]">Full name</span>
            <div className="flex min-h-14 items-center gap-3 rounded-[16px] border border-[#EAD7CA] bg-[#F5F0EC] px-4">
              <PersonIcon />
              <input
                autoComplete="name"
                className="flex-1 bg-transparent text-[16px] text-[#15130F] outline-none placeholder:text-zinc-400"
                id="name"
                name="name"
                placeholder="John Doe"
                required
                type="text"
              />
            </div>
          </label>

          <label className="flex flex-col gap-2">
            <span className="text-[15px] font-semibold text-[#15130F]">Email</span>
            <div className="flex min-h-14 items-center gap-3 rounded-[16px] border border-[#EAD7CA] bg-[#F5F0EC] px-4">
              <MailIcon />
              <input
                autoComplete="email"
                className="flex-1 bg-transparent text-[16px] text-[#15130F] outline-none placeholder:text-zinc-400"
                id="email"
                name="email"
                placeholder="you@company.com"
                required
                type="email"
              />
            </div>
          </label>

          <label className="flex flex-col gap-2">
            <span className="text-[15px] font-semibold text-[#15130F]">Password</span>
            <div className="flex min-h-14 items-center gap-3 rounded-[16px] border border-[#EAD7CA] bg-[#F5F0EC] px-4">
              <LockIcon />
              <input
                autoComplete="new-password"
                className="flex-1 bg-transparent text-[16px] text-[#15130F] outline-none placeholder:text-zinc-400"
                id="password"
                name="password"
                placeholder="At least 8 characters"
                required
                type="password"
              />
            </div>
          </label>

          <label className="flex flex-col gap-2">
            <span className="text-[15px] font-semibold text-[#15130F]">Confirm password</span>
            <div className="flex min-h-14 items-center gap-3 rounded-[16px] border border-[#EAD7CA] bg-[#F5F0EC] px-4">
              <LockIcon />
              <input
                autoComplete="new-password"
                className="flex-1 bg-transparent text-[16px] text-[#15130F] outline-none placeholder:text-zinc-400"
                id="confirm-password"
                name="confirm-password"
                placeholder="Repeat password"
                required
                type="password"
              />
            </div>
          </label>

          {errorMessage ? (
            <p
              aria-live="polite"
              className="rounded-[16px] border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
            >
              {errorMessage}
            </p>
          ) : null}

          <Button
            className="min-h-[56px] rounded-[18px] bg-[#FF5C1A] text-base font-semibold hover:bg-[#E64205]"
            disabled={isPending}
            type="submit"
          >
            {isPending ? 'Creating account...' : 'Create account'}
          </Button>
        </form>
      </div>

      <div className="flex flex-col gap-4 rounded-[22px] bg-[#FFF5EF] px-5 py-5">
        <p className="text-center text-[15px] leading-6 text-[#6B625C]">
          Already have an account? Sign in to continue where you left off.
        </p>
        <Button
          asChild
          className="min-h-[52px] rounded-[18px] border border-[#EAD7CA] bg-white text-[#15130F] shadow-sm hover:bg-white/90"
          variant="outline"
        >
          <Link href="/login">Sign in</Link>
        </Button>
      </div>

      <AuthDivider />
      <div className="flex flex-col gap-3">
        <Button
          className="min-h-14 rounded-[18px] border border-[#EAD7CA] bg-white text-[#15130F] shadow-sm hover:bg-white/90"
          disabled={isPending || pendingProvider !== null}
          onClick={handleGoogleClick}
          type="button"
          variant="outline"
        >
          <GoogleIcon />
          {pendingProvider === 'google' ? 'Connecting Google...' : 'Continue with Google'}
        </Button>
        <Button
          className="min-h-14 rounded-[18px] border border-[#EAD7CA] bg-white text-[#15130F] shadow-sm hover:bg-white/90"
          disabled={isPending || pendingProvider !== null}
          onClick={handleGitHubClick}
          type="button"
          variant="outline"
        >
          <GitHubIcon />
          {pendingProvider === 'github' ? 'Connecting GitHub...' : 'Continue with GitHub'}
        </Button>
      </div>

      <AuthLegalFooter />
    </div>
  );
};
