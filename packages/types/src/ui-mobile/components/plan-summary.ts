import type { ViewProps } from 'react-native';

export interface PlanSummaryItem {
  label: string;
  value: string;
}

export type PlanSummaryProps = ViewProps & {
  createdAt?: string;
  items: PlanSummaryItem[];
  prompt: string;
};
