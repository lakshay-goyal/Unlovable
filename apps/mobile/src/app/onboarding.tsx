import { useAuthStatus } from '@repo/state-management';
import { mobileTheme } from '@repo/ui-mobile';
import { useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Image } from 'expo-image';
import { useEffect } from 'react';
import {
  Pressable,
  StyleSheet,
  Text as NativeText,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { writeOnboardingComplete } from '@/shared/storage/onboarding-storage';
import { routes } from '@/shared/navigation/routes';

export default function OnboardingScreen() {
  const router = useRouter();
  const authStatus = useAuthStatus();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const introProgress = useSharedValue(0);
  const isCompact = height < 760;

  useEffect(() => {
    introProgress.value = withTiming(1, {
      duration: 760,
      easing: Easing.out(Easing.cubic),
    });
  }, [introProgress]);

  useEffect(() => {
    if (authStatus === 'authenticated') {
      router.replace(routes.home);
    }
  }, [authStatus, router]);

  const gradientStyle = useAnimatedStyle(() => ({
    opacity: introProgress.value,
    transform: [{ translateY: (1 - introProgress.value) * height * 0.24 }],
  }));

  const contentStyle = useAnimatedStyle(() => ({
    opacity: introProgress.value,
    transform: [{ translateY: (1 - introProgress.value) * 46 }],
  }));

  async function onContinue() {
    await writeOnboardingComplete();
    router.replace(authStatus === 'authenticated' ? routes.home : routes.auth);
  }

  return (
    <View style={styles.root}>
      <Animated.View style={[styles.gradient, gradientStyle]} />

      <Animated.View
        style={[
          styles.content,
          {
            paddingBottom: Math.max(insets.bottom, 12) + 26,
            paddingTop: insets.top,
          },
          contentStyle,
        ]}
      >
        <View style={[styles.logoStage, { marginTop: isCompact ? 48 : 78 }]}>
          <ConnectorLogoCluster />
        </View>

        <View style={[styles.copy, { marginTop: isCompact ? 88 : 132 }]}>
          <NativeText style={styles.title}>
            Connect with any service, no code needed
          </NativeText>

          <View style={styles.features}>
            <FeatureRow
              icon="bolt.fill"
              body="Unlovable agent can access 40+ iOS and AI tools like ChatGPT, Calendar, Location and more."
            />
            <FeatureRow
              icon="tray.and.arrow.down.fill"
              body="If you ever get stuck, dedicated engineers can help you keep moving, 24/7."
            />
          </View>
        </View>

        <View
          style={[styles.footer, { bottom: Math.max(insets.bottom, 12) + 26 }]}
        >
          <View style={styles.ctaShell}>
            <Pressable
              accessibilityRole="button"
              onPress={onContinue}
              style={styles.ctaPressable}
            >
              <NativeText style={styles.ctaText}>Continue</NativeText>
            </Pressable>
          </View>
        </View>
      </Animated.View>
    </View>
  );
}

function ConnectorLogoCluster() {
  return (
    <View className="h-[126px] w-[228px] items-center justify-center">
      <View style={[styles.logoTile, styles.leftTile]}>
        <SymbolView
          name={{
            ios: 'brain.head.profile',
            android: 'psychology',
            web: 'psychology',
          }}
          size={42}
          tintColor="#15130f"
        />
      </View>
      <View style={[styles.logoTile, styles.rightTile]}>
        <SymbolView
          name={{
            ios: 'sparkles',
            android: 'auto_awesome',
            web: 'auto_awesome',
          }}
          size={48}
          tintColor="#178cff"
        />
      </View>
      <View style={[styles.logoTile, styles.centerTile]}>
        <Image
          contentFit="contain"
          source={require('@/assets/images/unlovable-mark.png')}
          style={styles.logo}
        />
      </View>
    </View>
  );
}

function FeatureRow({
  body,
  icon,
}: {
  body: string;
  icon: 'bolt.fill' | 'tray.and.arrow.down.fill';
}) {
  return (
    <View style={styles.featureRow}>
      <View style={styles.featureIcon}>
        <SymbolView
          name={{ ios: icon, android: 'bolt', web: 'bolt' }}
          size={25}
          tintColor="#fff4ec"
        />
      </View>
      <NativeText style={styles.featureText}>{body}</NativeText>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    backgroundColor: '#ffffff',
    flex: 1,
    overflow: 'hidden',
  },
  gradient: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#ff4b0a',
    experimental_backgroundImage:
      'linear-gradient(180deg, #fff9f5 0%, #ffc79e 18%, #ff812e 47%, #ff4b0a 100%)',
  },
  content: {
    flex: 1,
    paddingHorizontal: 38,
  },
  logoStage: {
    alignItems: 'center',
    height: 126,
  },
  copy: {
    alignItems: 'center',
    gap: 52,
  },
  title: {
    color: '#ffffff',
    fontFamily: mobileTheme.font.body.bold,
    fontSize: 18,
    lineHeight: 22,
    maxWidth: 340,
    textAlign: 'center',
  },
  features: {
    gap: 30,
    width: '100%',
  },
  featureRow: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: 22,
  },
  featureIcon: {
    alignItems: 'center',
    paddingTop: 3,
    width: 36,
  },
  featureText: {
    color: '#ffffff',
    flex: 1,
    fontFamily: mobileTheme.font.body.semibold,
    fontSize: 18,
    lineHeight: 31,
  },
  footer: {
    left: 38,
    position: 'absolute',
    right: 38,
  },
  ctaShell: {
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderRadius: 999,
    justifyContent: 'center',
    minHeight: 92,
    overflow: 'hidden',
    shadowColor: '#9b2b05',
    shadowOffset: { height: 8, width: 0 },
    shadowOpacity: 0.18,
    shadowRadius: 12,
  },
  ctaPressable: {
    alignItems: 'center',
    alignSelf: 'stretch',
    flex: 1,
    justifyContent: 'center',
    minHeight: 92,
  },
  ctaText: {
    color: '#15130f',
    fontFamily: mobileTheme.font.body.bold,
    fontSize: 22,
    lineHeight: 26,
  },
  logoTile: {
    alignItems: 'center',
    backgroundColor: '#fffaf6',
    borderRadius: 24,
    height: 88,
    justifyContent: 'center',
    position: 'absolute',
    shadowColor: '#9b2b05',
    shadowOffset: { height: 12, width: 0 },
    shadowOpacity: 0.16,
    shadowRadius: 18,
    width: 88,
  },
  leftTile: {
    left: 12,
    top: 26,
    transform: [{ rotate: '-13deg' }],
    zIndex: 1,
  },
  centerTile: {
    backgroundColor: '#ffffff',
    height: 94,
    top: 6,
    transform: [{ rotate: '-2deg' }],
    width: 94,
    zIndex: 3,
  },
  rightTile: {
    right: 10,
    top: 24,
    transform: [{ rotate: '13deg' }],
    zIndex: 2,
  },
  logo: {
    height: 54,
    width: 54,
  },
});
