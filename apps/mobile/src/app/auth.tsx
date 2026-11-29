import * as Linking from 'expo-linking';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';

import { useAuthStatus } from '@repo/client-state';
import { Button, Screen, Text } from '@repo/ui-mobile';

import type { AuthMode, SocialProvider } from '@repo/shared-types/mobile/app/auth';

import { authClient, authScheme } from '@/features/auth/auth-client';
import { refreshAuthSnapshot } from '@/features/auth/auth-state-sync';
import {
  AuthDivider,
  AuthIconInput,
  AuthSocialButtons,
  AuthDecorBackground,
} from '@/features/auth/components/auth-ui';
import { MobileLogo } from '@/shared/brand/mobile-logo';
import { routes } from '@/shared/navigation/routes';

const socialCallbackPath = '/home';

export default function AuthScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ mode?: string }>();
  const authStatus = useAuthStatus();
  const initialMode: AuthMode = params.mode === 'signup' ? 'signup' : 'login';
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [keepSignedIn, setKeepSignedIn] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);
  const [pendingProvider, setPendingProvider] = useState<SocialProvider | null>(null);
  const [prevParamMode, setPrevParamMode] = useState(params.mode);

  // Sync mode with the route param during render instead of in an effect,
  // so switching login/signup doesn't trigger a cascading re-render.
  if (params.mode !== prevParamMode) {
    setPrevParamMode(params.mode);
    if (params.mode === 'signup' || params.mode === 'login') {
      setMode(params.mode);
    }
  }

  useEffect(() => {
    if (authStatus === 'authenticated') {
      router.replace(routes.home);
    }
  }, [authStatus, router]);

  async function onEmailSubmit() {
    setErrorMessage(null);

    if (mode === 'signup' && password !== confirmPassword) {
      setErrorMessage('Passwords do not match.');
      return;
    }

    setIsPending(true);

    try {
      const result =
        mode === 'login'
          ? await authClient.signIn.email({ email, password })
          : await authClient.signUp.email({ email, name, password });

      if (result.error) {
        setErrorMessage(result.error.message ?? 'Authentication failed.');
        return;
      }

      await refreshAuthSnapshot();
      router.replace(routes.home);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Authentication failed.');
    } finally {
      setIsPending(false);
    }
  }

  async function onSocialSignIn(provider: SocialProvider) {
    setErrorMessage(null);
    setPendingProvider(provider);

    try {
      const result = await authClient.signIn.social({
        provider,
        callbackURL: Linking.createURL(socialCallbackPath, {
          scheme: authScheme,
        }),
      });

      if (result.error) {
        setErrorMessage(result.error.message ?? 'Social login failed.');
        return;
      }

      await refreshAuthSnapshot();
      router.replace(routes.home);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Social login failed.');
    } finally {
      setPendingProvider(null);
    }
  }

  const isLogin = mode === 'login';

  return (
    <View className="flex-1 bg-[#FFF9F6]">
      <AuthDecorBackground />
      <Screen className="bg-transparent" contentClassName="px-6">
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          className="flex-1"
        >
          <ScrollView
            contentContainerClassName="flex-grow pb-8 pt-2"
            showsVerticalScrollIndicator={false}
          >
            <View className="gap-6">
              <View className="items-center gap-3">
                <View className="size-[88px] items-center justify-center rounded-[28px] bg-white shadow-sm">
                  <MobileLogo size={52} />
                </View>
                <Text className="text-center text-[34px] font-bold text-[#15130F]">
                  {isLogin ? 'Welcome back' : 'Create account'}
                </Text>
                <Text className="max-w-[300px] text-center text-[17px] leading-6 text-[#6B625C]">
                  {isLogin
                    ? 'Sign in to continue building amazing things.'
                    : 'Create your account and start building in seconds.'}
                </Text>
              </View>

              <View className="gap-5 rounded-[24px] border border-[#EAD7CA] bg-white p-5 shadow-sm">
                {isLogin ? null : (
                  <AuthIconInput
                    autoComplete="name"
                    icon="person"
                    label="Full name"
                    onChangeText={setName}
                    placeholder="Lakshay Goyal"
                    textContentType="name"
                    value={name}
                  />
                )}
                <AuthIconInput
                  autoComplete="email"
                  icon="envelope"
                  keyboardType="email-address"
                  label="Email"
                  onChangeText={setEmail}
                  placeholder="you@company.com"
                  textContentType="emailAddress"
                  value={email}
                />
                <AuthIconInput
                  icon="lock"
                  label="Password"
                  labelRight={
                    isLogin ? (
                      <Pressable accessibilityRole="button">
                        <Text className="text-[14px] font-semibold text-[#FF5C1A]">Forgot?</Text>
                      </Pressable>
                    ) : null
                  }
                  onChangeText={setPassword}
                  placeholder="At least 8 characters"
                  secureTextEntry
                  textContentType={isLogin ? 'password' : 'newPassword'}
                  value={password}
                />
                {isLogin ? null : (
                  <AuthIconInput
                    icon="lock"
                    label="Confirm password"
                    onChangeText={setConfirmPassword}
                    placeholder="Repeat password"
                    secureTextEntry
                    textContentType="newPassword"
                    value={confirmPassword}
                  />
                )}

                {isLogin ? (
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: keepSignedIn }}
                    className="flex-row items-center gap-3"
                    onPress={() => setKeepSignedIn((current) => !current)}
                  >
                    <View
                      className={
                        keepSignedIn
                          ? 'size-5 items-center justify-center rounded-md bg-[#FF5C1A]'
                          : 'size-5 rounded-md border border-[#EAD7CA] bg-white'
                      }
                    >
                      {keepSignedIn ? (
                        <SymbolView
                          name={{ ios: 'checkmark', android: 'check', web: 'check' }}
                          size={12}
                          tintColor="#ffffff"
                        />
                      ) : null}
                    </View>
                    <Text className="text-[15px] font-medium text-[#15130F]">
                      Keep me signed in
                    </Text>
                  </Pressable>
                ) : null}

                {errorMessage ? (
                  <View className="rounded-[16px] border border-red-200 bg-red-50 px-4 py-3">
                    <Text
                      className="text-sm font-medium text-red-700"
                      accessibilityLiveRegion="polite"
                    >
                      {errorMessage}
                    </Text>
                  </View>
                ) : null}

                <Button
                  className="min-h-[56px] rounded-[18px] bg-[#FF5C1A]"
                  loading={isPending}
                  onPress={() => {
                    void onEmailSubmit();
                  }}
                  rightIcon={
                    <SymbolView
                      name={{ ios: 'arrow.right', android: 'arrow_forward', web: 'arrow_forward' }}
                      size={17}
                      tintColor="#ffffff"
                    />
                  }
                  size="lg"
                >
                  {isLogin ? 'Sign in' : 'Create account'}
                </Button>
              </View>

              <View className="gap-4 rounded-[22px] bg-[#FFF5EF] px-5 py-5">
                <Text className="text-center text-[15px] leading-6 text-[#6B625C]">
                  {isLogin
                    ? 'New to Unlovable? Create an account and start building in seconds.'
                    : 'Already have an account? Sign in to continue where you left off.'}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  className="min-h-[52px] flex-row items-center justify-center gap-2 rounded-[18px] border border-[#EAD7CA] bg-white shadow-sm"
                  onPress={() => setMode(isLogin ? 'signup' : 'login')}
                >
                  <Text className="text-[16px] font-semibold text-[#15130F]">
                    {isLogin ? 'Create account' : 'Sign in'}
                  </Text>
                  <SymbolView
                    name={{ ios: 'arrow.right', android: 'arrow_forward', web: 'arrow_forward' }}
                    size={16}
                    tintColor="#FF5C1A"
                  />
                </Pressable>
              </View>

              <AuthDivider />
              <AuthSocialButtons
                disabled={isPending || pendingProvider !== null}
                onPress={(provider) => {
                  void onSocialSignIn(provider);
                }}
                pendingProvider={pendingProvider}
              />
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Screen>
    </View>
  );
}
