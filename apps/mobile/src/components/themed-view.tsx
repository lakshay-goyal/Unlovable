import { useTheme } from '@/hooks/use-theme';
import type { ThemedViewProps } from '@repo/types/mobile/components/themed-view';
import { View } from 'react-native';

export type { ThemedViewProps } from '@repo/types/mobile/components/themed-view';

export function ThemedView({ style, lightColor, darkColor, type, ...otherProps }: ThemedViewProps) {
  const theme = useTheme();

  return <View style={[{ backgroundColor: theme[type ?? 'background'] }, style]} {...otherProps} />;
}
