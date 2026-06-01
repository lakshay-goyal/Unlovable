import {
  buildModeLabels,
  techStackLabels,
} from "../../landing/types/landing-draft";

export function formatPlanDate(value: Date | string) {
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export function getTechStackLabel(value: string) {
  return value in techStackLabels
    ? techStackLabels[value as keyof typeof techStackLabels]
    : value;
}

export function getBuildModeLabel(value: string) {
  return value in buildModeLabels
    ? buildModeLabels[value as keyof typeof buildModeLabels]
    : value;
}
