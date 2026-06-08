import {
  BottomSheetModal,
  BottomSheetView,
  type BottomSheetMethods,
} from '@expo/ui/community/bottom-sheet';
import { useEffect, useRef, type ReactNode } from 'react';
import { StyleSheet } from 'react-native';

export interface NativeBottomSheetProps {
  children: ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  snapPoints?: Array<string | number>;
}

export const NativeBottomSheet = ({
  children,
  onOpenChange,
  open,
  snapPoints = ['48%'],
}: NativeBottomSheetProps) => {
  const sheetRef = useRef<BottomSheetMethods>(null);

  useEffect(() => {
    if (open) {
      sheetRef.current?.present();
      return;
    }

    sheetRef.current?.dismiss();
  }, [open]);

  const handleClose = (): void => {
    onOpenChange(false);
  };

  return (
    <BottomSheetModal
      backgroundStyle={styles.sheet}
      enablePanDownToClose
      onClose={handleClose}
      ref={sheetRef}
      snapPoints={snapPoints}
    >
      <BottomSheetView style={styles.content}>{children}</BottomSheetView>
    </BottomSheetModal>
  );
};

const styles = StyleSheet.create({
  sheet: {
    backgroundColor: '#fffaf6',
  },
  content: {
    paddingHorizontal: 20,
    paddingBottom: 28,
    paddingTop: 8,
  },
});
