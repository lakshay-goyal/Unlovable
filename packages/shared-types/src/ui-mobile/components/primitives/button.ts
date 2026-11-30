import type { ButtonVariant, ButtonSize } from '@repo/utils/constants/types/mobile-ui';
import type { ReactNode } from 'react';
import type { PressableProps } from 'react-native';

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
