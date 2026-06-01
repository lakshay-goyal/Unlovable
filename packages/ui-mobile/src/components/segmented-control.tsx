import { SegmentedControl as NativeSegmentedControl } from "@expo/ui/community/segmented-control";
import { View, type ViewProps } from "react-native";

import { cn } from "../lib/cn";

export type SegmentedControlOption<TValue extends string> = {
  label: string;
  value: TValue;
};

export type SegmentedControlProps<TValue extends string> = ViewProps & {
  options: SegmentedControlOption<TValue>[];
  value: TValue;
  onValueChange: (value: TValue) => void;
};

export function SegmentedControl<TValue extends string>({
  className,
  onValueChange,
  options,
  value,
  ...props
}: SegmentedControlProps<TValue>) {
  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );

  return (
    <View className={cn("min-h-10 justify-center", className)} {...props}>
      <NativeSegmentedControl
        appearance="light"
        selectedIndex={selectedIndex}
        style={{ height: 36 }}
        values={options.map((option) => option.label)}
        onChange={(event) => {
          const option = options[event.nativeEvent.selectedSegmentIndex];
          if (option) {
            onValueChange(option.value);
          }
        }}
      />
    </View>
  );
}
