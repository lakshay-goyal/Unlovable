import { View } from 'react-native';

import type { ThemedViewProps } from '@repo/shared-types/mobile/components/themed-view';

import { useTheme } from '@/hooks/use-theme';

export type { ThemedViewProps } from '@repo/shared-types/mobile/components/themed-view';

export function ThemedView({ style, lightColor, darkColor, type, ...otherProps }: ThemedViewProps) {
  const theme = useTheme();

  return <View style={[{ backgroundColor: theme[type ?? 'background'] }, style]} {...otherProps} />;
}
