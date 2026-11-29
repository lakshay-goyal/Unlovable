import type { TextProps as NativeTextProps } from 'react-native';

export type TextFamily = 'body' | 'accent';
export type TextVariant = 'title' | 'subtitle' | 'body' | 'muted' | 'label' | 'accent';
export type TextProps = NativeTextProps & {
  className?: string;
  family?: TextFamily;
  variant?: TextVariant;
};
