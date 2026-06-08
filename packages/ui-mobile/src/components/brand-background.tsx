import { StyleSheet, View, type ViewProps } from 'react-native';

import { cn } from '../lib/cn';

type BrandBackgroundProps = ViewProps & {
  intensity?: 'soft' | 'hero';
};

export function BrandBackground({
  children,
  className,
  intensity = 'hero',
  style,
  ...props
}: BrandBackgroundProps) {
  const lines = intensity === 'hero' ? 9 : 6;

  return (
    <View
      className={cn('flex-1 overflow-hidden bg-[#fff8f4]', className)}
      style={[intensity === 'hero' ? styles.hero : styles.soft, style]}
      {...props}
    >
      <View pointerEvents="none" style={styles.topWash} />
      <View pointerEvents="none" style={styles.bottomHeat} />
      <View pointerEvents="none" style={styles.grid}>
        {Array.from({ length: lines }).map((_, index) => (
          <View
            key={`h-${index}`}
            style={[styles.hLine, { top: `${12 + index * 9}%` }]}
          />
        ))}
        {Array.from({ length: lines }).map((_, index) => (
          <View
            key={`v-${index}`}
            style={[styles.vLine, { left: `${8 + index * 11}%` }]}
          />
        ))}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    experimental_backgroundImage:
      'linear-gradient(180deg, #fff8f4 0%, #ffd1b5 28%, #ff8a35 56%, #ff4b0a 100%)',
  },
  soft: {
    experimental_backgroundImage:
      'linear-gradient(180deg, #fffaf6 0%, #ffe5d4 45%, #fff8f4 100%)',
  },
  topWash: {
    backgroundColor: 'rgba(255,255,255,0.58)',
    height: 260,
    left: -40,
    position: 'absolute',
    right: -40,
    top: -120,
    transform: [{ rotate: '-8deg' }],
  },
  bottomHeat: {
    backgroundColor: 'rgba(255,75,10,0.22)',
    borderTopLeftRadius: 180,
    borderTopRightRadius: 180,
    bottom: -110,
    height: 260,
    left: -45,
    position: 'absolute',
    right: -45,
  },
  grid: {
    bottom: 0,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
    opacity: 0.18,
  },
  hLine: {
    backgroundColor: 'rgba(255,255,255,0.62)',
    height: StyleSheet.hairlineWidth,
    left: 0,
    position: 'absolute',
    right: 0,
  },
  vLine: {
    backgroundColor: 'rgba(255,255,255,0.44)',
    bottom: 0,
    position: 'absolute',
    top: 0,
    width: StyleSheet.hairlineWidth,
  },
});
