import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { useAuthStatus } from '@repo/state-management';

import { routes } from '@/shared/navigation/routes';

export default function IndexScreen() {
  const router = useRouter();
  const authStatus = useAuthStatus();

  useEffect(() => {
    if (authStatus === 'pending') return;

    const nextRoute = authStatus === 'authenticated' ? routes.home : routes.onboarding;

    const frame = requestAnimationFrame(() => {
      router.replace(nextRoute);
    });

    return () => cancelAnimationFrame(frame);
  }, [authStatus, router]);

  return (
    <View className="flex-1 items-center justify-center bg-white">
      <ActivityIndicator color="#ff4b0a" />
    </View>
  );
}
