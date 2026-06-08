import { Pressable, ScrollView, type ScrollViewProps } from 'react-native';

import { cn } from '../lib/cn';

import { Text } from './text';

export interface OptionPill<TValue extends string> {
  label: string;
  value: TValue;
}

export type OptionPillGroupProps<TValue extends string> = ScrollViewProps & {
  options: Array<OptionPill<TValue>>;
  value: TValue;
  onValueChange: (value: TValue) => void;
};

function handlePressFactory<TValue extends string>(
  onValueChange: (value: TValue) => void,
  optionValue: TValue
): () => void {
  return function handlePress(): void {
    onValueChange(optionValue);
  };
}

export const OptionPillGroup = <TValue extends string>({
  className,
  contentContainerClassName,
  onValueChange,
  options,
  value,
  ...props
}: OptionPillGroupProps<TValue>) => (
    <ScrollView
      horizontal
      className={className}
      contentContainerClassName={cn('gap-2', contentContainerClassName)}
      showsHorizontalScrollIndicator={false}
      {...props}
    >
      {options.map((option) => {
        const selected = option.value === value;

        return (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected }}
            className={cn(
              'min-h-9 justify-center rounded-full border px-4',
              selected ? 'border-[#ff4b0a] bg-[#fff0eb]' : 'border-zinc-200 bg-white'
            )}
            key={option.value}
            onPress={handlePressFactory(onValueChange, option.value)}
          >
            <Text
              className={cn('text-sm font-semibold', selected ? 'text-[#ff4b0a]' : 'text-zinc-700')}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
