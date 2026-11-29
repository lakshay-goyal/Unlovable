import type { TextInputProps } from 'react-native';

export type SocialProvider = 'google' | 'github';

export type AuthSocialButtonsProps = {
  disabled?: boolean;
  onPress: (provider: SocialProvider) => void;
  pendingProvider: SocialProvider | null;
};

export type AuthIconInputProps = TextInputProps & {
  icon: 'envelope' | 'lock' | 'person';
  label: string;
  labelRight?: React.ReactNode;
};
