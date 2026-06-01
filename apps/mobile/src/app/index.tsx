import { useAuthStatus } from '@repo/state-management';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { readOnboardingComplete } from '@/shared/storage/onboarding-storage';
import { routes } from '@/shared/navigation/routes';

export default function IndexScreen() {
  const router = useRouter();
  const authStatus = useAuthStatus();
  const [hasCheckedOnboarding, setHasCheckedOnboarding] = useState(false);
  const [hasCompletedOnboarding, setHasCompletedOnboarding] = useState(false);

  useEffect(() => {
    let mounted = true;

    void readOnboardingComplete().then((complete) => {
      if (!mounted) return;
      setHasCompletedOnboarding(complete);
      setHasCheckedOnboarding(true);
    });

    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!hasCheckedOnboarding) return;

    const nextRoute = !hasCompletedOnboarding
      ? routes.onboarding
      : authStatus === 'authenticated'
        ? routes.home
        : authStatus === 'unauthenticated'
          ? routes.auth
          : null;

    if (!nextRoute) return;

    const frame = requestAnimationFrame(() => {
      router.replace(nextRoute);
    });

    return () => cancelAnimationFrame(frame);
  }, [authStatus, hasCheckedOnboarding, hasCompletedOnboarding, router]);

  return (
    <View className="flex-1 items-center justify-center bg-white">
      <ActivityIndicator color="#ff4b0a" />
    </View>
  );
}
