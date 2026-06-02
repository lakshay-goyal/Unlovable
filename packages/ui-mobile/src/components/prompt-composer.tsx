import { Pressable, TextInput, View, type TextInputProps } from "react-native";

import { cn } from "../lib/cn";
import { mobileTheme } from "../theme";
import { Text } from "./text";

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

export function PromptComposer({
  accessoryLeft,
  accessoryMiddle,
  accessoryRight,
  actionLabel = "Submit prompt",
  className,
  errorMessage,
  loading,
  onSubmit,
  style,
  ...props
}: PromptComposerProps) {
  return (
    <View
      className={cn(
        "rounded-[26px] border border-white/80 bg-[#fffaf6] px-4 pb-3 pt-4 shadow-sm",
        className,
      )}
    >
      <TextInput
        className="min-h-[86px] text-[17px] leading-6 text-[#15130f]"
        multiline
        placeholderTextColor="#7d716b"
        returnKeyType="done"
        style={[
          { fontFamily: mobileTheme.font.body.medium, fontWeight: "400" },
          style,
        ]}
        submitBehavior="blurAndSubmit"
        textAlignVertical="top"
        {...props}
      />
      <View className="min-h-11 flex-row items-center justify-between gap-3">
        <View className="min-w-10 flex-row items-center gap-2">
          {accessoryLeft}
        </View>
        <View className="flex-1 items-center">{accessoryMiddle}</View>
        <View className="flex-row items-center gap-3">
          {accessoryRight}
          <Pressable
            accessibilityLabel={actionLabel}
            accessibilityRole="button"
            className={cn(
              "size-12 items-center justify-center rounded-full bg-[#15130f] shadow-sm",
              loading ? "opacity-50" : null,
            )}
            disabled={loading}
            onPress={onSubmit}
          >
            <Text className="text-[22px] font-semibold text-white">↑</Text>
          </Pressable>
        </View>
      </View>
      {errorMessage ? (
        <Text
          className="pt-2 text-sm text-red-600"
          accessibilityLiveRegion="polite"
        >
          {errorMessage}
        </Text>
      ) : null}
    </View>
  );
}
