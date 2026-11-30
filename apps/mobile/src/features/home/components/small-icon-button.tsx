import { SymbolView } from 'expo-symbols';
import { Pressable } from 'react-native';

export function SmallIconButton({
  accessibilityLabel,
  icon,
  onPress,
}: {
  accessibilityLabel: string;
  icon: 'xmark';
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      className="size-10 items-center justify-center rounded-full border border-[#e8e8e8] bg-white"
      onPress={onPress}
    >
      <SymbolView
        name={{ ios: icon, android: 'close', web: 'close' }}
        size={19}
        tintColor="#15130f"
      />
    </Pressable>
  );
}
