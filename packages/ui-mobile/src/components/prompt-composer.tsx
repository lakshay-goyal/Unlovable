import { Pressable, TextInput, View, type TextInputProps } from 'react-native';

import { cn } from '../lib/cn';
import { mobileTheme } from '../theme';

import { Text } from './text';

export type PromptComposerProps = TextInputProps & {
  actionLabel?: string;
  accessoryLeft?: React.ReactNode;
  accessoryMiddle?: React.ReactNode;
  accessoryRight?: React.ReactNode;
  className?: string;
  errorMessage?: string | null;
  loading?: boolean;
  onSubmit: () => void;
};

export const PromptComposer = ({
  accessoryLeft,
  accessoryMiddle,
  accessoryRight,
  actionLabel = 'Submit prompt',
  className,
  errorMessage,
  loading,
  onSubmit,
  style,
  ...props
}: PromptComposerProps) => {
  const hasAccessoryMiddle = accessoryMiddle !== null && accessoryMiddle !== undefined;

  const handleSubmit = (): void => {
    onSubmit();
  };

  return (
    <View
      className={cn(
        'rounded-[28px] border border-[#ead7ca] bg-white px-4 pt-4 pb-3 shadow-sm',
        className
      )}
    >
      <TextInput
        className="min-h-[118px] text-[17px] leading-6 text-[#15130f]"
        multiline
        placeholderTextColor="#8b817a"
        returnKeyType="done"
        style={[{ fontFamily: mobileTheme.font.body.medium, fontWeight: '400' }, style]}
        submitBehavior="blurAndSubmit"
        textAlignVertical="top"
        {...props}
      />
      <View className="mt-3 min-h-12 flex-row items-end justify-between gap-3 border-t border-[#f0e2d8] pt-3">
        <View className="flex-1 flex-row flex-wrap items-center gap-2">{accessoryLeft}</View>
        {hasAccessoryMiddle ? <View className="flex-1 items-center">{accessoryMiddle}</View> : null}
        <View className="shrink-0 flex-row items-center gap-2">
          {accessoryRight}
          <Pressable
            accessibilityLabel={actionLabel}
            accessibilityRole="button"
            className={cn(
              'size-12 items-center justify-center rounded-full bg-[#ff4b0a] shadow-sm',
              loading ? 'opacity-50' : null
            )}
            disabled={loading}
            onPress={handleSubmit}
          >
            <Text className="text-[20px] font-semibold text-white">→</Text>
          </Pressable>
        </View>
      </View>
      {errorMessage ? (
        <Text className="pt-2 text-sm text-red-600" accessibilityLiveRegion="polite">
          {errorMessage}
        </Text>
      ) : null}
    </View>
  );
};
