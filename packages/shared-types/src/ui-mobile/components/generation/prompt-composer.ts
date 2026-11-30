import type { TextInputProps } from 'react-native';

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
