import { View } from 'react-native';

import type { CardProps } from '@repo/types/ui-mobile/components/card';

import { cn } from '../lib/cn';
import { mobileTheme } from '../theme';

export const Card = ({ className, ...props }: CardProps) => (
  <View className={cn(mobileTheme.surface, className)} {...props} />
);
