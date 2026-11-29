import type { ViewProps } from 'react-native';

export interface SegmentedControlOption<TValue extends string> {
  label: string;
  value: TValue;
}

export type SegmentedControlProps<TValue extends string> = ViewProps & {
  options: Array<SegmentedControlOption<TValue>>;
  value: TValue;
  onValueChange: (value: TValue) => void;
};
