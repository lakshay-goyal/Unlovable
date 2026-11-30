import { View } from 'react-native';

import { cn } from '../../lib/cn';
import { mobileTheme } from '../../theme';

import type { CardProps } from '@repo/shared-types/ui-mobile/components/primitives/card';

export const Card = ({ className, ...props }: CardProps) => (
  <View className={cn(mobileTheme.surface, className)} {...props} />
);
