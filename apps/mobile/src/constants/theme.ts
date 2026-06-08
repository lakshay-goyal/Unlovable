/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://reactnativeunistyles.vercel.app), etc.
 */

import { Platform } from 'react-native';
import {
  MobileColors,
  MobileSpacing,
  MAX_CONTENT_WIDTH,
  BottomTabInset as ConfigBottomTabInset,
} from '@repo/config';

// Re-export from config for centralized management
export { MobileColors as Colors, MobileSpacing as Spacing };
export type ThemeColor = keyof typeof MobileColors.light & keyof typeof MobileColors.dark;

// Platform-specific fonts (cannot be moved to config due to Platform API)
export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

// Re-export from config with Platform integration
export const BottomTabInset =
  Platform.select({ ios: ConfigBottomTabInset.ios, android: ConfigBottomTabInset.android }) ?? 0;
export const MaxContentWidth = MAX_CONTENT_WIDTH;
