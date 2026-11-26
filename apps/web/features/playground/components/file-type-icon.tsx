import { cn } from '@repo/ui-web/lib/utils';
import {
  BracesIcon,
  FileCodeIcon,
  FileIcon,
  FileTextIcon,
  ImageIcon,
  PaletteIcon,
  Settings2Icon,
} from 'lucide-react';

import type { LucideIcon } from 'lucide-react';

interface FileTone {
  icon: LucideIcon;
  /** Icon color class. */
  text: string;
  /** Soft tinted tile background class. */
  tile: string;
}

const neutralTone: FileTone = { icon: FileIcon, text: 'text-ink-faint', tile: 'bg-cream-deep' };

/** Picks an accent color + icon for a file based on its extension. */
export function getFileTone(filePath?: string | null): FileTone {
  const name = filePath?.split('/').pop()?.toLowerCase() ?? '';
  const ext = name.includes('.') ? (name.split('.').pop() ?? '') : '';

  if (name.startsWith('.') || name.includes('config') || name.endsWith('rc')) {
    return { icon: Settings2Icon, text: 'text-ink-soft', tile: 'bg-cream-deep' };
  }

  switch (ext) {
    case 'tsx':
    case 'jsx':
    case 'ts':
    case 'js':
    case 'mjs':
    case 'cjs':
      return { icon: FileCodeIcon, text: 'text-sky-deep', tile: 'bg-sky-soft' };
    case 'css':
    case 'scss':
      return { icon: PaletteIcon, text: 'text-lilac-deep', tile: 'bg-lilac-soft' };
    case 'json':
      return { icon: BracesIcon, text: 'text-ink', tile: 'bg-sun-soft' };
    case 'html':
      return { icon: FileCodeIcon, text: 'text-coral-deep', tile: 'bg-coral-soft' };
    case 'md':
    case 'txt':
      return { icon: FileTextIcon, text: 'text-sage-deep', tile: 'bg-sage-soft' };
    case 'svg':
    case 'png':
    case 'jpg':
    case 'jpeg':
    case 'webp':
    case 'ico':
      return { icon: ImageIcon, text: 'text-coral-deep', tile: 'bg-blush-soft' };
    default:
      return neutralTone;
  }
}

/** File icon tinted by file type; `tile` wraps it in a soft rounded square. */
export const FileTypeIcon = ({
  path,
  tile = false,
  className,
}: {
  path?: string | null;
  tile?: boolean;
  className?: string;
}) => {
  const tone = getFileTone(path);
  const Icon = tone.icon;

  if (!tile) {
    return <Icon className={cn('size-4 shrink-0', tone.text, className)} aria-hidden="true" />;
  }

  return (
    <span
      className={cn(
        'flex size-8 shrink-0 items-center justify-center rounded-[10px]',
        tone.tile,
        className
      )}
      aria-hidden="true"
    >
      <Icon className={cn('size-4', tone.text)} />
    </span>
  );
};
