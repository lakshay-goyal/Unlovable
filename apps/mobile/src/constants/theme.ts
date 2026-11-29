import { Platform } from 'react-native';

import {
  BottomTabInset as ConfigBottomTabInset,
  MAX_CONTENT_WIDTH,
  MobileColors,
  MobileSpacing,
} from '@repo/service-integrations';
export { MobileColors as Colors, MobileSpacing as Spacing };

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
