import { SegmentedControl as NativeSegmentedControl } from '@expo/ui/community/segmented-control';
import { View } from 'react-native';

import { cn } from '../../lib/cn';

import type { SegmentedControlProps } from '@repo/shared-types/ui-mobile/components/navigation/segmented-control';

export const SegmentedControl = <TValue extends string>({
  className,
  onValueChange,
  options,
  value,
  ...props
}: SegmentedControlProps<TValue>) => {
  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value)
  );

  const handleChange = (event: { nativeEvent: { selectedSegmentIndex: number } }): void => {
    const option = options[event.nativeEvent.selectedSegmentIndex];
    if (option) {
      onValueChange(option.value);
    }
  };

  return (
    <View className={cn('min-h-10 justify-center', className)} {...props}>
      <NativeSegmentedControl
        appearance="light"
        selectedIndex={selectedIndex}
        style={{ height: 36 }}
        values={options.map((option) => option.label)}
        onChange={handleChange}
      />
    </View>
  );
};
