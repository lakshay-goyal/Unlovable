import { View } from 'react-native';

import { cn } from '../../lib/cn';

import type { GlassSurfaceProps } from '@repo/shared-types/ui-mobile/components/primitives/glass-surface';

export const GlassSurface = ({
  children,
  className,
  tone = 'light',
  ...props
}: GlassSurfaceProps) => (
  <View
    className={cn(
      'rounded-[26px] border p-5 shadow-sm',
      tone === 'light' ? 'border-white/80 bg-white/75' : null,
      tone === 'warm' ? 'border-[#ffd9c8] bg-[#fff5ef]/90' : null,
      tone === 'dark' ? 'border-white/15 bg-[#15130f]/88' : null,
      className
    )}
    {...props}
  >
    {children}
  </View>
);
