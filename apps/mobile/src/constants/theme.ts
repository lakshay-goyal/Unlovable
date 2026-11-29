import { Platform } from 'react-native';

import {
  BottomTabInset as ConfigBottomTabInset,
  MAX_CONTENT_WIDTH,
  MobileColors,
  MobileSpacing,
  mobileFontsByPlatform,
} from '@repo/utils/constants';
export { MobileColors as Colors, MobileSpacing as Spacing };

// The app selects a platform from the shared font definitions.
export const Fonts = Platform.select(mobileFontsByPlatform);

// Re-export from config with Platform integration
export const BottomTabInset =
  Platform.select({ ios: ConfigBottomTabInset.ios, android: ConfigBottomTabInset.android }) ?? 0;
export const MaxContentWidth = MAX_CONTENT_WIDTH;
