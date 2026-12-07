import type { AccentTone } from '../landing-decor';
import type { LucideIcon } from 'lucide-react';

export interface ProductPanelCopyProps {
  icon: LucideIcon;
  tone: AccentTone;
  label: string;
  title: string;
  points: readonly string[];
}
