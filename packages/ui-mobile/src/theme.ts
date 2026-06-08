export const mobileTheme = {
  color: {
    brand: '#ff4b0a',
    brandDeep: '#d93205',
    brandSoft: '#fff0e8',
    ink: '#15130f',
    muted: '#6b625c',
    panel: '#fffaf6',
    line: '#ead7ca',
  },
  font: {
    body: {
      regular: 'Rajdhani_400Regular',
      medium: 'Rajdhani_500Medium',
      semibold: 'Rajdhani_600SemiBold',
      bold: 'Rajdhani_700Bold',
    },
    accent: {
      regular: 'Orbitron_400Regular',
      medium: 'Orbitron_500Medium',
      semibold: 'Orbitron_600SemiBold',
      bold: 'Orbitron_700Bold',
    },
  },
  screen: 'flex-1 bg-[#fff8f4] dark:bg-zinc-950',
  surface:
    'rounded-[22px] border border-[#ead7ca] bg-[#fffaf6] p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900',
  text: {
    title:
      'text-3xl font-bold tracking-normal text-[#15130f] dark:text-zinc-50',
    subtitle:
      'text-xl font-semibold tracking-normal text-[#15130f] dark:text-zinc-50',
    body: 'text-base tracking-normal text-[#2d2925] dark:text-zinc-200',
    muted: 'text-sm tracking-normal text-[#6b625c] dark:text-zinc-400',
    label:
      'text-sm font-semibold tracking-normal text-[#5c5048] dark:text-zinc-300',
    accent: 'text-xs font-semibold uppercase tracking-normal text-[#ff4b0a]',
  },
  button: {
    base: 'min-w-0 flex-row items-center justify-center gap-2 rounded-[18px] active:opacity-85 disabled:opacity-50',
    size: {
      sm: 'min-h-10 px-3',
      md: 'min-h-12 px-4',
      lg: 'min-h-14 px-5',
    },
    variant: {
      primary: 'bg-[#15130f] shadow-sm',
      brand: 'bg-[#ff4b0a] shadow-sm',
      secondary: 'bg-[#fff0e8] dark:bg-zinc-800',
      outline: 'border border-[#ead7ca] bg-white/70 dark:border-zinc-700',
      ghost: 'bg-transparent',
    },
    text: {
      primary: 'font-semibold text-white dark:text-zinc-950',
      brand: 'font-semibold text-white',
      secondary: 'font-semibold text-[#15130f] dark:text-zinc-50',
      outline: 'font-semibold text-[#15130f] dark:text-zinc-50',
      ghost: 'font-semibold text-[#15130f] dark:text-zinc-50',
    },
  },
} as const;
