import type { ViewProps } from 'react-native';

export interface NativePickerOption<TValue extends string> {
  label: string;
  value: TValue;
}

export type NativePickerMenuProps<TValue extends string> = ViewProps & {
  label?: string;
  options: Array<NativePickerOption<TValue>>;
  size?: 'default' | 'compact';
  value: TValue;
  onValueChange: (value: TValue) => void;
};
