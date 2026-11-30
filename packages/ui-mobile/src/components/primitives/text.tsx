import { Text as NativeText } from 'react-native';

import { cn } from '../../lib/cn';
import { mobileTheme } from '../../theme';

import type {
  TextFamily,
  TextProps,
  TextVariant,
} from '@repo/shared-types/ui-mobile/components/primitives/text';

export type {
  TextProps,
  TextVariant,
} from '@repo/shared-types/ui-mobile/components/primitives/text';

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
