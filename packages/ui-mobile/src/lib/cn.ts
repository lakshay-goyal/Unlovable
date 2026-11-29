import type { ClassValue } from '@repo/shared-types/ui-mobile/lib/cn';

export function cn(...values: ClassValue[]): string {
  return values.filter(Boolean).join(' ');
}
