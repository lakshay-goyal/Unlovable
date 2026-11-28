import type { TextInputProps } from 'react-native';

export type FormInputProps = TextInputProps & {
  className?: string;
  error?: string | null;
  label?: string;
};
