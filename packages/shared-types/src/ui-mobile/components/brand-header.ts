import type { ReactNode } from 'react';
import type { ViewProps } from 'react-native';

export type BrandHeaderProps = ViewProps & {
  mark: ReactNode;
  name?: string;
  leftAccessory?: ReactNode;
  rightAccessory?: ReactNode;
};
