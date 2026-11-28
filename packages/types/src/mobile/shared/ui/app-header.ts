import type { SymbolView } from 'expo-symbols';
import type { ComponentProps } from 'react';

export type SymbolName = ComponentProps<typeof SymbolView>['name'];
