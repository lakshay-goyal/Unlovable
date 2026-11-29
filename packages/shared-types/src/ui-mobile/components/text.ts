import type { TextVariant } from '@repo/utils/constants/types/mobile-ui';
import type { TextProps as NativeTextProps } from 'react-native';
export type { TextVariant } from '@repo/utils/constants/types/mobile-ui';

export type TextFamily = 'body' | 'accent';
export type TextProps = NativeTextProps & {
  className?: string;
  family?: TextFamily;
  variant?: TextVariant;
};
