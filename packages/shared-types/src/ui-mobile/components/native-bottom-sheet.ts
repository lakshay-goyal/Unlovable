import type { ReactNode } from 'react';

export interface NativeBottomSheetProps {
  children: ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  snapPoints?: Array<string | number>;
}
