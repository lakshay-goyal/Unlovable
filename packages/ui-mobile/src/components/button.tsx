import {
  ActivityIndicator,
  Pressable,
  type PressableProps,
} from 'react-native';
import type { ReactNode } from 'react';

import { cn } from '../lib/cn';
import { mobileTheme } from '../theme';
import { Text } from './text';

export type ButtonVariant = keyof typeof mobileTheme.button.variant;
export type ButtonSize = keyof typeof mobileTheme.button.size;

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

export function Button({
  children,
  className,
  disabled,
  leftIcon,
  loading = false,
  rightIcon,
  size = 'md',
  textClassName,
  variant = 'primary',
  ...props
}: ButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      className={cn(
        mobileTheme.button.base,
        mobileTheme.button.size[size],
        mobileTheme.button.variant[variant],
        className
      )}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? (
        <ActivityIndicator />
      ) : (
        <>
          {leftIcon}
          <Text className={cn(mobileTheme.button.text[variant], textClassName)}>
            {children}
          </Text>
          {rightIcon}
        </>
      )}
    </Pressable>
  );
}
