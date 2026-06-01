import { buildModeLabels, techStackLabels, type BuildMode, type TechStack } from '@repo/state-management';

export function getTechStackLabel(value: string) {
  return techStackLabels[value as TechStack] ?? value;
}

export function getBuildModeLabel(value: string) {
  return buildModeLabels[value as BuildMode] ?? value;
}

export function formatPlanDate(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}
