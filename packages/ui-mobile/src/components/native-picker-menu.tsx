import { Host, Picker } from "@expo/ui";
import { StyleSheet, View, type ViewProps } from "react-native";

import { cn } from "../lib/cn";
import { Text } from "./text";

export type NativePickerOption<TValue extends string> = {
  label: string;
  value: TValue;
};

export type NativePickerMenuProps<TValue extends string> = ViewProps & {
  label?: string;
  options: NativePickerOption<TValue>[];
  value: TValue;
  onValueChange: (value: TValue) => void;
};

export function NativePickerMenu<TValue extends string>({
  className,
  label,
  onValueChange,
  options,
  value,
  ...props
}: NativePickerMenuProps<TValue>) {
  const selected = options.find((option) => option.value === value);

  return (
    <View className={cn("gap-2", className)} {...props}>
      {label ? <Text variant="label">{label}</Text> : null}
      <View className="min-h-12 flex-row items-center justify-between rounded-[18px] border border-[#ead7ca] bg-white/80 px-4">
        <View className="flex-1">
          <Text className="text-base font-semibold text-[#15130f]">
            {selected?.label ?? "Select"}
          </Text>
        </View>
        <Host matchContents style={styles.pickerHost}>
          <Picker selectedValue={value} onValueChange={onValueChange} appearance="menu">
            {options.map((option) => (
              <Picker.Item key={option.value} label={option.label} value={option.value} />
            ))}
          </Picker>
        </Host>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  pickerHost: {
    minHeight: 36,
    minWidth: 44,
  },
});
