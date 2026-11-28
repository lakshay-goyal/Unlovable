import { Host, Picker } from '@expo/ui';
import { StyleSheet, View } from 'react-native';

import type { NativePickerMenuProps } from '@repo/types/ui-mobile/components/native-picker-menu';

import { cn } from '../lib/cn';

import { Text } from './text';

export const NativePickerMenu = <TValue extends string>({
  className,
  label,
  onValueChange,
  options,
  size = 'default',
  value,
  ...props
}: NativePickerMenuProps<TValue>) => {
  const isCompact = size === 'compact';

  const handleValueChange = (newValue: TValue): void => {
    onValueChange(newValue);
  };

  return (
    <View className={cn('gap-2', className)} {...props}>
      {label ? <Text variant="label">{label}</Text> : null}
      <View
        className={cn(
          'flex-row items-center justify-between border border-[#ead7ca] bg-white/80',
          isCompact ? 'min-h-10 rounded-[14px] px-3' : 'min-h-12 rounded-[18px] px-4'
        )}
      >
        <Host matchContents style={isCompact ? styles.compactPickerHost : styles.pickerHost}>
          <Picker selectedValue={value} onValueChange={handleValueChange} appearance="menu">
            {options.map((option) => (
              <Picker.Item key={option.value} label={option.label} value={option.value} />
            ))}
          </Picker>
        </Host>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  pickerHost: {
    minHeight: 36,
    minWidth: 44,
  },
  compactPickerHost: {
    minHeight: 32,
    minWidth: 36,
  },
});
