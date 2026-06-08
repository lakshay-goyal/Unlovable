import { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  View,
} from 'react-native';
import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useAuthStatus } from '@repo/state-management';
import {
  BrandBackground,
  Button,
  FormInput,
  GlassSurface,
  NativeBottomSheet,
  Screen,
  SegmentedControl,
  Text,
} from '@repo/ui-mobile';

import { authClient, authScheme } from '@/features/auth/auth-client';
import { refreshAuthSnapshot } from '@/features/auth/auth-state-sync';
import { MobileLogo } from '@/shared/brand/mobile-logo';
import { routes } from '@/shared/navigation/routes';

type AuthMode = 'login' | 'signup';
type SocialProvider = 'google' | 'github';

const authModes = [
  { label: 'Login', value: 'login' },
  { label: 'Sign up', value: 'signup' },
] satisfies { label: string; value: AuthMode }[];
const socialCallbackPath = '/home';

export default function AuthScreen() {
  const router = useRouter();
  const authStatus = useAuthStatus();
  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);
  const [pendingProvider, setPendingProvider] = useState<SocialProvider | null>(
    null
  );
  const [sheetOpen, setSheetOpen] = useState(false);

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
      setErrorMessage(
        error instanceof Error ? error.message : 'Authentication failed.'
      );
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
      setSheetOpen(false);
      router.replace(routes.home);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Social login failed.'
      );
    } finally {
      setPendingProvider(null);
    }
  }

  return (
    <BrandBackground intensity="soft">
      <Screen className="bg-transparent" contentClassName="px-6">
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          className="flex-1"
        >
          <ScrollView
            contentContainerClassName="flex-grow justify-center py-8"
            showsVerticalScrollIndicator={false}
          >
            <View className="gap-6">
              <View className="items-center gap-4">
                <View className="size-[86px] items-center justify-center rounded-[28px] bg-white shadow-sm">
                  <MobileLogo size={52} />
                </View>
                <View className="items-center gap-2">
                  <Text className="text-center text-[38px] leading-[42px] font-bold text-[#15130f]">
                    {mode === 'login' ? 'Welcome back' : 'Create account'}
                  </Text>
                  <Text className="max-w-[300px] text-center text-[18px] leading-6 font-medium text-[#6b625c]">
                    Sign in to continue building with Unlovable.
                  </Text>
                </View>
              </View>

              <GlassSurface className="gap-5 p-5" tone="warm">
                <SegmentedControl
                  options={authModes}
                  value={mode}
                  onValueChange={setMode}
                />
                {mode === 'signup' ? (
                  <FormInput
                    autoComplete="name"
                    label="Full name"
                    onChangeText={setName}
                    placeholder="Lakshay Goyal"
                    textContentType="name"
                    value={name}
                  />
                ) : null}
                <FormInput
                  autoComplete="email"
                  keyboardType="email-address"
                  label="Email"
                  onChangeText={setEmail}
                  placeholder="you@company.com"
                  textContentType="emailAddress"
                  value={email}
                />
                <FormInput
                  label="Password"
                  onChangeText={setPassword}
                  placeholder="At least 8 characters"
                  secureTextEntry
                  textContentType={
                    mode === 'login' ? 'password' : 'newPassword'
                  }
                  value={password}
                />
                {mode === 'signup' ? (
                  <FormInput
                    label="Confirm password"
                    onChangeText={setConfirmPassword}
                    placeholder="Repeat password"
                    secureTextEntry
                    textContentType="newPassword"
                    value={confirmPassword}
                  />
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
                  loading={isPending}
                  onPress={onEmailSubmit}
                  rightIcon={
                    <SymbolView
                      name={{
                        ios: 'arrow.right',
                        android: 'arrow_forward',
                        web: 'arrow_forward',
                      }}
                      size={17}
                      tintColor="#ffffff"
                    />
                  }
                  size="lg"
                >
                  {mode === 'login' ? 'Login' : 'Create account'}
                </Button>
                <Button
                  className="border-[#ead7ca] bg-white/80"
                  disabled={isPending || pendingProvider !== null}
                  leftIcon={
                    <SymbolView
                      name={{
                        ios: 'person.crop.circle.badge.plus',
                        android: 'person_add',
                        web: 'person_add',
                      }}
                      size={18}
                      tintColor="#15130f"
                    />
                  }
                  onPress={() => setSheetOpen(true)}
                  size="lg"
                  variant="outline"
                >
                  Google or GitHub
                </Button>
              </GlassSurface>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>

        <NativeBottomSheet
          open={sheetOpen}
          onOpenChange={setSheetOpen}
          snapPoints={['42%']}
        >
          <View className="gap-4">
            <View className="items-center gap-2 pb-1">
              <View className="h-1 w-10 rounded-full bg-[#d7c4b8]" />
              <Text className="text-[28px] font-bold text-[#15130f]">
                Continue with
              </Text>
              <Text className="text-center text-[16px] leading-5 font-medium text-[#6b625c]">
                Choose Google or GitHub to sign in.
              </Text>
            </View>
            <SocialButton
              disabled={pendingProvider !== null}
              iosIcon="person.crop.circle.fill"
              label={
                pendingProvider === 'github'
                  ? 'Connecting GitHub...'
                  : 'Continue with GitHub'
              }
              onPress={() => onSocialSignIn('github')}
            />
            <SocialButton
              disabled={pendingProvider !== null}
              iosIcon="globe"
              label={
                pendingProvider === 'google'
                  ? 'Connecting Google...'
                  : 'Continue with Google'
              }
              onPress={() => onSocialSignIn('google')}
            />
          </View>
        </NativeBottomSheet>
      </Screen>
    </BrandBackground>
  );
}

function SocialButton({
  disabled,
  iosIcon,
  label,
  onPress,
}: {
  disabled: boolean;
  iosIcon: 'globe' | 'person.crop.circle.fill';
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      className="min-h-16 flex-row items-center gap-4 rounded-[22px] border border-[#ead7ca] bg-white px-4 shadow-sm disabled:opacity-50"
      disabled={disabled}
      onPress={onPress}
    >
      <View className="size-10 items-center justify-center rounded-[14px] bg-[#fff0e8]">
        <SymbolView
          name={{ ios: iosIcon, android: 'public', web: 'globe' }}
          size={21}
          tintColor="#ff4b0a"
        />
      </View>
      <Text className="flex-1 text-base font-semibold text-[#15130f]">
        {label}
      </Text>
      <SymbolView
        name={{
          ios: 'chevron.right',
          android: 'chevron_right',
          web: 'chevron_right',
        }}
        size={17}
        tintColor="#8a7c73"
      />
    </Pressable>
  );
}
