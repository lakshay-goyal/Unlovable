import { ActivityIndicator, Pressable } from 'react-native';

import type { ButtonProps } from '@repo/types/ui-mobile/components/button';

import { cn } from '../lib/cn';
import { mobileTheme } from '../theme';

import { Text } from './text';

export type {
  ButtonProps,
  ButtonSize,
  ButtonVariant,
} from '@repo/types/ui-mobile/components/button';

export const Button = ({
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
}: ButtonProps) => (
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
        <Text className={cn(mobileTheme.button.text[variant], textClassName)}>{children}</Text>
        {rightIcon}
      </>
    )}
  </Pressable>
);
