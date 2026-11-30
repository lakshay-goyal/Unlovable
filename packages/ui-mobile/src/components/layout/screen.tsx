import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { cn } from '../../lib/cn';
import { mobileTheme } from '../../theme';

import type { ScreenProps } from '@repo/shared-types/ui-mobile/components/layout/screen';

export const Screen = ({ children, className, contentClassName, style, ...props }: ScreenProps) => {
  const insets = useSafeAreaInsets();

  return (
    <View
      className={cn(mobileTheme.screen, className)}
      style={[
        {
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
        style,
      ]}
      {...props}
    >
      <View className={cn('flex-1 px-4', contentClassName)}>{children}</View>
    </View>
  );
};
