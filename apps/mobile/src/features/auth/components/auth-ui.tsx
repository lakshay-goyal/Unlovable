import { Pressable, TextInput, View, type TextInputProps } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { Text } from '@repo/ui-mobile';

export const authColors = {
  background: '#FFF9F6',
  primary: '#FF5C1A',
  primaryDark: '#E64205',
  text: '#15130F',
  textMuted: '#6B625C',
  textSubtle: '#8A7C73',
  border: '#EAD7CA',
  card: '#FFFFFF',
  inputBg: '#F5F0EC',
  peach: '#FFF0E8',
  peachSection: '#FFF5EF',
} as const;

export function AuthDecorBackground() {
  return (
    <>
      <View
        pointerEvents="none"
        className="absolute -right-16 -top-10 size-56 rounded-full bg-[#FFE8DC] opacity-70"
      />
      <View
        pointerEvents="none"
        className="absolute -left-20 top-[38%] size-72 rounded-full bg-[#FFE5D8] opacity-50"
      />
      <View
        pointerEvents="none"
        className="absolute -bottom-24 right-[-40px] size-80 rounded-full bg-[#FFD9C8] opacity-40"
      />
    </>
  );
}

export function AuthDivider({ label = 'or continue with' }: { label?: string }) {
  return (
    <View className="flex-row items-center gap-3">
      <View className="h-px flex-1 bg-[#EAD7CA]" />
      <Text className="text-[14px] font-medium text-[#8A7C73]">{label}</Text>
      <View className="h-px flex-1 bg-[#EAD7CA]" />
    </View>
  );
}

type SocialProvider = 'google' | 'github';

type AuthSocialButtonsProps = {
  disabled?: boolean;
  onPress: (provider: SocialProvider) => void;
  pendingProvider: SocialProvider | null;
};

export function AuthSocialButtons({ disabled, onPress, pendingProvider }: AuthSocialButtonsProps) {
  return (
    <View className="gap-3">
      <Pressable
        accessibilityRole="button"
        className="min-h-14 flex-row items-center justify-center gap-3 rounded-[18px] border border-[#EAD7CA] bg-white px-4 shadow-sm disabled:opacity-50"
        disabled={disabled}
        onPress={() => onPress('google')}
      >
        <SymbolView
          name={{ ios: 'globe', android: 'public', web: 'public' }}
          size={20}
          tintColor="#4285F4"
        />
        <Text className="text-[16px] font-semibold text-[#15130F]">
          {pendingProvider === 'google' ? 'Connecting Google...' : 'Continue with Google'}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        className="min-h-14 flex-row items-center justify-center gap-3 rounded-[18px] border border-[#EAD7CA] bg-white px-4 shadow-sm disabled:opacity-50"
        disabled={disabled}
        onPress={() => onPress('github')}
      >
        <SymbolView
          name={{ ios: 'chevron.left.forwardslash.chevron.right', android: 'code', web: 'code' }}
          size={18}
          tintColor="#15130F"
        />
        <Text className="text-[16px] font-semibold text-[#15130F]">
          {pendingProvider === 'github' ? 'Connecting GitHub...' : 'Continue with GitHub'}
        </Text>
      </Pressable>
    </View>
  );
}

export function AuthLegalFooter() {
  return (
    <Text className="text-center text-[13px] leading-5 text-[#8A7C73]">
      By continuing, you agree to our{' '}
      <Text className="text-[13px] font-semibold text-[#FF5C1A]">Terms of Service</Text> and{' '}
      <Text className="text-[13px] font-semibold text-[#FF5C1A]">Privacy Policy</Text>.
    </Text>
  );
}

type AuthIconInputProps = TextInputProps & {
  icon: 'envelope' | 'lock' | 'person';
  label: string;
  labelRight?: React.ReactNode;
};

export function AuthIconInput({ icon, label, labelRight, ...props }: AuthIconInputProps) {
  return (
    <View className="gap-2">
      <View className="flex-row items-center justify-between">
        <Text className="text-[15px] font-semibold text-[#15130F]">{label}</Text>
        {labelRight}
      </View>
      <View className="min-h-14 flex-row items-center gap-3 rounded-[16px] border border-[#EAD7CA] bg-[#F5F0EC] px-4">
        <SymbolView
          name={{
            ios: icon === 'envelope' ? 'envelope' : icon === 'lock' ? 'lock' : 'person',
            android: icon === 'envelope' ? 'mail' : icon === 'lock' ? 'lock' : 'person',
            web: icon === 'envelope' ? 'mail' : icon === 'lock' ? 'lock' : 'person',
          }}
          size={18}
          tintColor="#8A7C73"
        />
        <TextInput
          autoCapitalize="none"
          className="flex-1 text-[16px] text-[#15130F]"
          placeholderTextColor="#9CA3AF"
          {...props}
        />
      </View>
    </View>
  );
}
