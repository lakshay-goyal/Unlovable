import { TextInput, type TextInputProps, View } from 'react-native';

import { cn } from '../lib/cn';
import { mobileTheme } from '../theme';
import { Text } from './text';

export type FormInputProps = TextInputProps & {
  className?: string;
  error?: string | null;
  label?: string;
};

export function FormInput({
  className,
  error,
  label,
  style,
  ...props
}: FormInputProps) {
  return (
    <View className="gap-2">
      {label ? <Text variant="label">{label}</Text> : null}
      <TextInput
        autoCapitalize="none"
        className={cn(
          'min-h-14 rounded-[18px] border border-[#ead7ca] bg-white/90 px-4 text-base text-[#15130f]',
          'placeholder:text-zinc-400 focus:border-[#ff4b0a]',
          error ? 'border-red-400' : null,
          className
        )}
        placeholderTextColor="#9ca3af"
        style={[
          { fontFamily: mobileTheme.font.body.medium, fontWeight: '400' },
          style,
        ]}
        {...props}
      />
      {error ? (
        <Text className="text-sm text-red-600" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}
