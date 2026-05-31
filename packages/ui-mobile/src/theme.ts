export const mobileTheme = {
  screen: "flex-1 bg-white dark:bg-zinc-950",
  surface: "rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900",
  text: {
    title: "text-3xl font-bold text-zinc-950 dark:text-zinc-50 text-white",
    subtitle: "text-xl font-semibold text-zinc-950 dark:text-zinc-50 text-white",
    body: "text-base text-zinc-800 dark:text-zinc-200 text-white",
    muted: "text-sm text-zinc-500 dark:text-zinc-400",
    label: "text-sm font-medium text-zinc-700 dark:text-zinc-300",
  },
  button: {
    base: "items-center justify-center rounded-xl active:opacity-80 disabled:opacity-50",
    size: {
      sm: "min-h-10 px-3",
      md: "min-h-12 px-4",
      lg: "min-h-14 px-5",
    },
    variant: {
      primary: "bg-zinc-950 dark:bg-zinc-50",
      secondary: "bg-zinc-100 dark:bg-zinc-800",
      outline: "border border-zinc-300 bg-transparent dark:border-zinc-700",
    },
    text: {
      primary: "font-semibold text-white dark:text-zinc-950",
      secondary: "font-semibold text-zinc-950 dark:text-zinc-50",
      outline: "font-semibold text-zinc-950 dark:text-zinc-50",
    },
  },
} as const;
