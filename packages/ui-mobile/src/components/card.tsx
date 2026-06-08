import { View, type ViewProps } from 'react-native';

import { cn } from '../lib/cn';
import { mobileTheme } from '../theme';

export type CardProps = ViewProps & {
  className?: string;
};

export function Card({ className, ...props }: CardProps) {
  return <View className={cn(mobileTheme.surface, className)} {...props} />;
}
