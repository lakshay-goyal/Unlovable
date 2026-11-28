import type { ScrollViewProps } from 'react-native';

export interface OptionPill<TValue extends string> {
  label: string;
  value: TValue;
}

export type OptionPillGroupProps<TValue extends string> = ScrollViewProps & {
  options: Array<OptionPill<TValue>>;
  value: TValue;
  onValueChange: (value: TValue) => void;
};
