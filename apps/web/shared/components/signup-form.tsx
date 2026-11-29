'use client';

import { ArrowRightIcon, CircleAlertIcon } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useState } from 'react';

import { authClient } from '@repo/auth/client';
import { cn } from '@repo/ui-web/lib/utils';

import type { SocialProvider } from '@repo/shared-types/web/shared/components/signup-form';

import { getAuthCallbackURL } from '@/features/auth/utils/auth-callback-url';

const labelClass = 'text-ink-soft pl-1 text-[13px] font-medium';

const inputClass =
  'bg-cream-deep/70 text-ink placeholder:text-ink-faint hover:bg-cream-deep focus-visible:bg-paper focus-visible:border-coral/60 focus-visible:shadow-glow h-12 w-full rounded-2xl border border-transparent px-4 text-[15px] transition-[background-color,border-color,box-shadow] outline-none disabled:opacity-60';

const socialButtonClass =
  'border-line bg-paper text-ink hover:bg-cream focus-visible:shadow-glow focus-visible:border-coral/60 inline-flex h-11 items-center justify-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors outline-none disabled:pointer-events-none disabled:opacity-60';

const primaryButtonClass =
  'group bg-coral shadow-soft hover:bg-coral-deep focus-visible:shadow-glow mt-1 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full text-[15px] font-semibold text-white transition-colors outline-none disabled:pointer-events-none disabled:opacity-60';

const GoogleIcon = () => (
  <svg aria-hidden viewBox="0 0 24 24" className="size-4">
    <path
      fill="currentColor"
      d="M12.48 10.92v3.28h7.84c-.24 1.84-.853 3.187-1.787 4.133-1.147 1.147-2.933 2.4-6.053 2.4-4.827 0-8.6-3.893-8.6-8.72s3.773-8.72 8.6-8.72c2.6 0 4.507 1.027 5.907 2.347l2.307-2.307C18.747 1.44 16.133 0 12.48 0 5.867 0 .307 5.387.307 12s5.56 12 12.173 12c3.573 0 6.267-1.173 8.373-3.36 2.16-2.16 2.84-5.213 2.84-7.667 0-.76-.053-1.467-.173-2.053H12.48z"
    />
  </svg>
);

const GitHubIcon = () => (
  <svg aria-hidden viewBox="0 0 24 24" className="size-4">
    <path
      fill="currentColor"
      d="M12 .5C5.65.5.5 5.65.5 12c0 5.09 3.29 9.4 7.86 10.93.58.1.79-.25.79-.56v-2.03c-3.2.7-3.88-1.36-3.88-1.36-.53-1.34-1.29-1.69-1.29-1.69-1.05-.72.08-.71.08-.71 1.16.08 1.78 1.19 1.78 1.19 1.04 1.77 2.72 1.26 3.38.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.68 0-1.25.45-2.28 1.19-3.08-.12-.29-.52-1.46.11-3.04 0 0 .97-.31 3.17 1.18A10.9 10.9 0 0 1 12 6.17c.98 0 1.94.13 2.85.39 2.2-1.49 3.17-1.18 3.17-1.18.63 1.58.23 2.75.11 3.04.74.8 1.19 1.83 1.19 3.08 0 4.41-2.69 5.39-5.25 5.68.41.36.78 1.06.78 2.13v3.16c0 .31.21.67.8.56A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z"
    />
  </svg>
);

export const SignupForm = ({ className, ...props }: React.ComponentProps<'div'>) => {
  const router = useRouter();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);
  const [pendingProvider, setPendingProvider] = useState<SocialProvider | null>(null);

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

      const { error } = await authClient.signUp.email({ name, email, password });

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

  const handleSocialSignIn = useCallback(async (provider: SocialProvider) => {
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

  const handleSubmitForm = useCallback(
    (event: React.SyntheticEvent<HTMLFormElement>) => {
      void handleSubmit(event);
    },
    [handleSubmit]
  );

  const handleGoogleClick = useCallback(() => {
    void handleSocialSignIn('google');
  }, [handleSocialSignIn]);

  const handleGitHubClick = useCallback(() => {
    void handleSocialSignIn('github');
  }, [handleSocialSignIn]);

  const busy = isPending || pendingProvider !== null;

  return (
    <div className={cn('@container flex flex-col gap-5', className)} {...props}>
      <div className="grid grid-cols-1 gap-2.5 @sm:grid-cols-2">
        <button
          className={socialButtonClass}
          disabled={busy}
          onClick={handleGoogleClick}
          type="button"
        >
          <GoogleIcon />
          {pendingProvider === 'google' ? 'Connecting Google…' : 'Continue with Google'}
        </button>
        <button
          className={socialButtonClass}
          disabled={busy}
          onClick={handleGitHubClick}
          type="button"
        >
          <GitHubIcon />
          {pendingProvider === 'github' ? 'Connecting GitHub…' : 'Continue with GitHub'}
        </button>
      </div>

      <div className="text-ink-faint flex items-center gap-3 text-xs">
        <span aria-hidden="true" className="bg-line h-px flex-1" />
        or with email
        <span aria-hidden="true" className="bg-line h-px flex-1" />
      </div>

      <form className="flex flex-col gap-4" onSubmit={handleSubmitForm}>
        <div className="flex flex-col gap-1.5">
          <label className={labelClass} htmlFor="name">
            Full name
          </label>
          <input
            autoComplete="name"
            className={inputClass}
            id="name"
            name="name"
            placeholder="Ada Lovelace"
            required
            type="text"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className={labelClass} htmlFor="email">
            Email
          </label>
          <input
            autoComplete="email"
            className={inputClass}
            id="email"
            name="email"
            placeholder="you@company.com"
            required
            type="email"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <div className="grid grid-cols-1 gap-4 @sm:grid-cols-2 @sm:gap-3">
            <div className="flex flex-col gap-1.5">
              <label className={labelClass} htmlFor="password">
                Password
              </label>
              <input
                aria-describedby="password-hint"
                autoComplete="new-password"
                className={inputClass}
                id="password"
                name="password"
                placeholder="••••••••"
                required
                type="password"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className={labelClass} htmlFor="confirm-password">
                Confirm
              </label>
              <input
                autoComplete="new-password"
                className={inputClass}
                id="confirm-password"
                name="confirm-password"
                placeholder="••••••••"
                required
                type="password"
              />
            </div>
          </div>
          <p className="text-ink-faint pl-1 text-xs" id="password-hint">
            Must be at least 8 characters long.
          </p>
        </div>

        {errorMessage ? (
          <p
            aria-live="polite"
            className="bg-blush-soft text-ink flex items-start gap-2 rounded-2xl px-4 py-3 text-sm"
          >
            <CircleAlertIcon
              aria-hidden="true"
              className="text-coral-deep mt-0.5 size-4 shrink-0"
            />
            <span>{errorMessage}</span>
          </p>
        ) : null}

        <button className={primaryButtonClass} disabled={busy} type="submit">
          {isPending ? 'Creating account…' : 'Create account'}
          {isPending ? null : (
            <ArrowRightIcon
              aria-hidden="true"
              className="size-4 transition-transform group-hover:translate-x-0.5"
            />
          )}
        </button>

        <p className="text-ink-soft text-center text-sm">
          Already have an account?{' '}
          <Link
            className="text-coral-deep focus-visible:shadow-glow rounded-full px-0.5 font-medium underline-offset-4 outline-none hover:underline"
            href="/login"
          >
            Sign in
          </Link>
        </p>
      </form>

      <p className="text-ink-faint text-center text-xs leading-relaxed">
        By continuing, you agree to our{' '}
        <Link className="hover:text-ink-soft underline underline-offset-2" href="#">
          Terms of Service
        </Link>{' '}
        and{' '}
        <Link className="hover:text-ink-soft underline underline-offset-2" href="#">
          Privacy Policy
        </Link>
        .
      </p>
    </div>
  );
};
