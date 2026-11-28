import type { SymbolView } from 'expo-symbols';
import type { ComponentProps } from 'react';

export type SidebarTab = 'profile' | 'projects';

export type SymbolName = ComponentProps<typeof SymbolView>['name'];
