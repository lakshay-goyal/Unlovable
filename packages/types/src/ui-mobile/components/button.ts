import type { ReactNode } from 'react';
import type { PressableProps } from 'react-native';

export type ButtonVariant = 'primary' | 'brand' | 'secondary' | 'outline' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg';
export type ButtonProps = PressableProps & {
  children: ReactNode;
  className?: string;
  leftIcon?: ReactNode;
  loading?: boolean;
  rightIcon?: ReactNode;
  size?: ButtonSize;
  textClassName?: string;
  variant?: ButtonVariant;
};
