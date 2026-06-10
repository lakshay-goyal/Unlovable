import { Text } from '@repo/ui-mobile';
import { SymbolView } from 'expo-symbols';
import type { ComponentProps, ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { MobileLogo } from '@/shared/brand/mobile-logo';

type SymbolName = ComponentProps<typeof SymbolView>['name'];

function HeaderIconButton({
  accessibilityLabel,
  icon,
  onPress,
}: {
  accessibilityLabel: string;
  icon: SymbolName;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      className="size-11 items-center justify-center rounded-full"
      onPress={onPress}
    >
      <SymbolView name={icon} size={22} tintColor="#15130f" />
    </Pressable>
  );
}

export function AppHeader({
  centerTitle,
  leftAccessory,
  onHistoryPress,
  onMenuPress,
  rightAccessory,
  showLogo = true,
}: {
  centerTitle?: string;
  leftAccessory?: ReactNode;
  onHistoryPress?: () => void;
  onMenuPress?: () => void;
  rightAccessory?: ReactNode;
  showLogo?: boolean;
}) {
  const left =
    leftAccessory ??
    (onMenuPress ? (
      <HeaderIconButton
        accessibilityLabel="Open menu"
        icon={{ ios: 'line.3.horizontal', android: 'menu', web: 'menu' }}
        onPress={onMenuPress}
      />
    ) : (
      <View className="w-11" />
    ));

  const right =
    rightAccessory ??
    (onHistoryPress ? (
      <HeaderIconButton
        accessibilityLabel="View history"
        icon={{ ios: 'clock.arrow.circlepath', android: 'history', web: 'history' }}
        onPress={onHistoryPress}
      />
    ) : (
      <View className="w-11" />
    ));

  return (
    <View className="h-14 flex-row items-center justify-between">
      <View className="w-11 items-start">{left}</View>
      <View className="flex-row items-center gap-2">
        {showLogo && !centerTitle ? <MobileLogo size={24} /> : null}
        <Text className="text-[20px] font-bold text-[#15130f]">
          {centerTitle ?? 'Unlovable'}
        </Text>
      </View>
      <View className="w-11 items-end">{right}</View>
    </View>
  );
}

export function PreviewHeader({
  onClose,
  onShare,
}: {
  onClose: () => void;
  onShare?: () => void;
}) {
  return (
    <View className="h-14 flex-row items-center justify-between px-1">
      <HeaderIconButton
        accessibilityLabel="Close preview"
        icon={{ ios: 'xmark', android: 'close', web: 'close' }}
        onPress={onClose}
      />
      <Text className="text-[18px] font-bold text-[#15130f]">Preview</Text>
      {onShare ? (
        <HeaderIconButton
          accessibilityLabel="Share preview"
          icon={{
            ios: 'square.and.arrow.up',
            android: 'share',
            web: 'share',
          }}
          onPress={onShare}
        />
      ) : (
        <View className="w-11" />
      )}
    </View>
  );
}
