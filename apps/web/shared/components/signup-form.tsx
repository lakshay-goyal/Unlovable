'use client';

import { authClient } from '@repo/auth/client';
import { Button } from '@repo/ui-web/components/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@repo/ui-web/components/card';
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldSeparator,
} from '@repo/ui-web/components/field';
import { Input } from '@repo/ui-web/components/input';
import { cn } from '@repo/ui-web/lib/utils';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useState } from 'react';

import { getAuthCallbackURL } from '@/features/auth/utils/auth-callback-url';

type SocialProvider = 'google' | 'github';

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
    <div className={cn('flex flex-col gap-6', className)} {...props}>
      <Card className="gap-0 rounded-[19px] border-[#e6e6e4] bg-white p-0 shadow-[0_22px_55px_rgba(36,36,36,0.12)]">
        <CardHeader className="px-7 pt-7 pb-2 text-center">
          <CardTitle className="text-2xl font-semibold text-[#2b2b2b]">
            Create your account
          </CardTitle>
          <CardDescription className="text-[#6f6f6f]">
            Create your account and start building in seconds.
          </CardDescription>
        </CardHeader>
        <CardContent className="px-7 pt-4 pb-7">
          <form onSubmit={handleSubmitForm}>
            <FieldGroup>
              <Field>
                <Button
                  className="h-10 rounded-[10px] border-[#e6e6e4] bg-white text-[#2b2b2b] hover:bg-[#f1f1ef] hover:text-[#2b2b2b]"
                  disabled={busy}
                  onClick={handleGoogleClick}
                  type="button"
                  variant="outline"
                >
                  <GoogleIcon />
                  {pendingProvider === 'google' ? 'Connecting Google…' : 'Continue with Google'}
                </Button>
                <Button
                  className="h-10 rounded-[10px] border-[#e6e6e4] bg-white text-[#2b2b2b] hover:bg-[#f1f1ef] hover:text-[#2b2b2b]"
                  disabled={busy}
                  onClick={handleGitHubClick}
                  type="button"
                  variant="outline"
                >
                  <GitHubIcon />
                  {pendingProvider === 'github' ? 'Connecting GitHub…' : 'Continue with GitHub'}
                </Button>
              </Field>
              <FieldSeparator className="text-[#a4a4a4] *:data-[slot=field-separator-content]:bg-white">
                Or continue with
              </FieldSeparator>
              <Field>
                <FieldLabel className="text-[#2b2b2b]" htmlFor="name">
                  Full name
                </FieldLabel>
                <Input
                  autoComplete="name"
                  className="h-10 rounded-[10px] border-[#e6e6e4] bg-[#fafaf9] focus-visible:border-[#ff4b0a] focus-visible:ring-[#ff4b0a]/25"
                  id="name"
                  name="name"
                  placeholder="John Doe"
                  required
                  type="text"
                />
              </Field>
              <Field>
                <FieldLabel className="text-[#2b2b2b]" htmlFor="email">
                  Email
                </FieldLabel>
                <Input
                  autoComplete="email"
                  className="h-10 rounded-[10px] border-[#e6e6e4] bg-[#fafaf9] focus-visible:border-[#ff4b0a] focus-visible:ring-[#ff4b0a]/25"
                  id="email"
                  name="email"
                  placeholder="you@company.com"
                  required
                  type="email"
                />
              </Field>
              <Field>
                <Field className="grid grid-cols-2 gap-4">
                  <Field>
                    <FieldLabel className="text-[#2b2b2b]" htmlFor="password">
                      Password
                    </FieldLabel>
                    <Input
                      autoComplete="new-password"
                      className="h-10 rounded-[10px] border-[#e6e6e4] bg-[#fafaf9] focus-visible:border-[#ff4b0a] focus-visible:ring-[#ff4b0a]/25"
                      id="password"
                      name="password"
                      required
                      type="password"
                    />
                  </Field>
                  <Field>
                    <FieldLabel className="text-[#2b2b2b]" htmlFor="confirm-password">
                      Confirm
                    </FieldLabel>
                    <Input
                      autoComplete="new-password"
                      className="h-10 rounded-[10px] border-[#e6e6e4] bg-[#fafaf9] focus-visible:border-[#ff4b0a] focus-visible:ring-[#ff4b0a]/25"
                      id="confirm-password"
                      name="confirm-password"
                      required
                      type="password"
                    />
                  </Field>
                </Field>
                <FieldDescription className="text-[#a4a4a4]">
                  Must be at least 8 characters long.
                </FieldDescription>
              </Field>
              {errorMessage ? (
                <p
                  aria-live="polite"
                  className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive"
                >
                  {errorMessage}
                </p>
              ) : null}
              <Field>
                <Button
                  className="h-10 rounded-[10px] bg-[#ff4b0a] text-white shadow-sm hover:bg-[#e64205]"
                  disabled={busy}
                  type="submit"
                >
                  {isPending ? 'Creating account…' : 'Create account'}
                </Button>
                <FieldDescription className="text-center text-[#6f6f6f]">
                  Already have an account?{' '}
                  <Link className="font-medium text-[#ff4b0a] hover:underline" href="/login">
                    Sign in
                  </Link>
                </FieldDescription>
              </Field>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>
      <FieldDescription className="px-6 text-center text-[#a4a4a4]">
        By clicking continue, you agree to our{' '}
        <Link className="text-[#6f6f6f] underline underline-offset-2" href="#">
          Terms of Service
        </Link>{' '}
        and{' '}
        <Link className="text-[#6f6f6f] underline underline-offset-2" href="#">
          Privacy Policy
        </Link>
        .
      </FieldDescription>
    </div>
  );
};
