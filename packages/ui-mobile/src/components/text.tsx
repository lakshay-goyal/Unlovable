import { Text as NativeText, type TextProps as NativeTextProps } from 'react-native';

import type { TextFamily } from '@repo/types/ui-mobile/components/text';

import { cn } from '../lib/cn';
import { mobileTheme } from '../theme';

export type TextVariant = keyof typeof mobileTheme.text;

export type TextProps = NativeTextProps & {
  className?: string;
  family?: TextFamily;
  variant?: TextVariant;
};

function resolveFont(className: string | undefined, variant: TextVariant, family: TextFamily) {
  const weights = mobileTheme.font[family];

  if (className?.includes('font-bold') || variant === 'title') {
    return weights.bold;
  }

  if (className?.includes('font-semibold') || variant === 'subtitle' || variant === 'accent') {
    return weights.semibold;
  }

  if (className?.includes('font-medium') || variant === 'label') {
    return weights.medium;
  }

  return weights.regular;
}

export const Text = ({
  className,
  family = 'body',
  style,
  variant = 'body',
  ...props
}: TextProps) => {
  const resolvedFamily = variant === 'accent' ? 'accent' : family;

  return (
    <NativeText
      className={cn(mobileTheme.text[variant], className)}
      style={[
        {
          fontFamily: resolveFont(className, variant, resolvedFamily),
          fontWeight: '400',
        },
        style,
      ]}
      {...props}
    />
  );
};
