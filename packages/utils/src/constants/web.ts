export const HEARTBEAT_TICK_INTERVAL_MS = 5_000;
export const NETWORK_ERROR_STATUS = 0;

export const PLAN_SECTION_ACCENTS = [
  { tile: 'bg-coral-soft text-coral-deep', check: 'text-coral' },
  { tile: 'bg-sky-soft text-sky-deep', check: 'text-sky-deep' },
  { tile: 'bg-sun-soft text-ink', check: 'text-sun' },
  { tile: 'bg-sage-soft text-sage-deep', check: 'text-sage-deep' },
  { tile: 'bg-lilac-soft text-lilac-deep', check: 'text-lilac-deep' },
  { tile: 'bg-blush-soft text-coral-deep', check: 'text-blush' },
];

export const PLAN_PRIORITY_ACCENTS = [
  'bg-coral-soft text-coral-deep',
  'bg-sky-soft text-sky-deep',
  'bg-sun-soft text-ink',
  'bg-sage-soft text-sage-deep',
  'bg-lilac-soft text-lilac-deep',
  'bg-blush-soft text-coral-deep',
];

export const FILE_EXPLORER_ROOT_ITEM_ID = 'root';

export const SANDBOX_BOOT_STAGES = [
  { status: 'creating', label: 'Sandbox' },
  { status: 'syncing', label: 'Sync' },
  { status: 'installing', label: 'Install' },
  { status: 'building', label: 'Build' },
  { status: 'starting', label: 'Start' },
] as const;
