import { SymbolView } from 'expo-symbols';
import { Pressable, View } from 'react-native';

import { Text } from '@repo/ui-mobile';

import type { useAuthUser } from '@repo/client-state';

export function ProfileTab({
  onSignOut,
  user,
}: {
  onSignOut: () => void;
  user: ReturnType<typeof useAuthUser>;
}) {
  const initials = user?.name
    ? user.name
        .split(' ')
        .map((part) => part[0])
        .join('')
        .slice(0, 2)
        .toUpperCase()
    : 'U';

  return (
    <View className="flex-1 justify-between">
      <View className="gap-4">
        <View className="items-center gap-3 rounded-[20px] border border-[#e8e8e8] bg-[#fafafa] p-5">
          <View className="size-20 items-center justify-center rounded-[28px] bg-[#15130f]">
            <Text className="text-[26px] font-bold text-white">{initials}</Text>
          </View>
          <View className="items-center gap-1">
            <Text className="text-center text-[22px] font-bold text-[#15130f]">
              {user?.name ?? 'Signed in user'}
            </Text>
            <Text className="text-center text-[15px] font-medium text-[#6b625c]">
              {user?.email ?? 'No email available'}
            </Text>
          </View>
        </View>
      </View>

      <Pressable
        accessibilityRole="button"
        className="min-h-14 flex-row items-center justify-center gap-2 rounded-[18px] bg-[#15130f] px-4"
        onPress={onSignOut}
      >
        <SymbolView
          name={{
            ios: 'rectangle.portrait.and.arrow.right',
            android: 'logout',
            web: 'logout',
          }}
          size={18}
          tintColor="#ffffff"
        />
        <Text className="text-base font-semibold text-white">Sign out</Text>
      </Pressable>
    </View>
  );
}
