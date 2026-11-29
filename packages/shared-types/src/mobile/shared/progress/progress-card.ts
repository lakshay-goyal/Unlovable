import type { SymbolView } from 'expo-symbols';
import type { ComponentProps } from 'react';

export type StageState = 'running' | 'done' | 'error';

export type StageCard = {
  id: string;
  title: string;
  description: string;
  state: StageState;
  icon: {
    ios: string;
    android: string;
    web: string;
  };
};

export type SymbolName = ComponentProps<typeof SymbolView>['name'];
