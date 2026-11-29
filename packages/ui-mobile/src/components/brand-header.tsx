import { View } from 'react-native';

import { cn } from '../lib/cn';

import { Text } from './text';

import type { BrandHeaderProps } from '@repo/shared-types/ui-mobile/components/brand-header';

export const BrandHeader = ({
  className,
  leftAccessory,
  mark,
  name = 'Unlovable',
  rightAccessory,
  ...props
}: BrandHeaderProps) => (
  <View className={cn('h-16 flex-row items-center justify-between', className)} {...props}>
    <View className="w-12 items-start">{leftAccessory}</View>
    <View className="flex-row items-center gap-2">
      {mark}
      <Text className="text-[24px] font-bold tracking-normal text-[#15130f]">{name}</Text>
    </View>
    <View className="w-12 items-end">{rightAccessory}</View>
  </View>
);
