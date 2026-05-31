import { Button, Card, Screen, Text } from '@repo/ui-mobile';
import * as Device from 'expo-device';
import { Platform, View } from 'react-native';

import { AnimatedIcon } from '@/components/animated-icon';
import { WebBadge } from '@/components/web-badge';

function getDevMenuHint() {
  if (Platform.OS === 'web') {
    return 'Use browser devtools';
  }

  if (Device.isDevice) {
    return 'Shake the device or press m in the terminal';
  }

  return Platform.OS === 'android' ? 'Press cmd+m or ctrl+m' : 'Press cmd+d';
}

export default function HomeScreen() {
  return (
    <Screen contentClassName="items-center justify-center gap-5 pb-24">
      <View className="items-center gap-4">
        <AnimatedIcon />
        <Text className="text-center" variant="title">
          Unlovable Mobile
        </Text>
        <Text className="max-w-sm text-center" variant="muted">
          NativeWind is wired through Expo and shared mobile UI now lives in @repo/ui-mobile.
        </Text>
      </View>

      <Card className="w-full max-w-sm gap-3">
        <Text variant="label">Workspace ready</Text>
        <Text variant="body">Edit shared mobile components in packages/ui-mobile/src.</Text>
        <Button accessibilityLabel="NativeWind setup check" onPress={() => {}}>
          NativeWind active
        </Button>
        <Text variant="muted">{getDevMenuHint()}</Text>
      </Card>

      {Platform.OS === 'web' && <WebBadge />}
    </Screen>
  );
}
