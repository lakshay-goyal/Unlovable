import { View, type ViewProps } from 'react-native';

import { cn } from '../lib/cn';
import { Card } from './card';
import { Text } from './text';

export type PlanSummaryItem = {
  label: string;
  value: string;
};

export type PlanSummaryProps = ViewProps & {
  createdAt?: string;
  items: PlanSummaryItem[];
  prompt: string;
};

export function PlanSummary({
  className,
  createdAt,
  items,
  prompt,
  ...props
}: PlanSummaryProps) {
  return (
    <View className={cn('gap-4', className)} {...props}>
      <Card className="gap-3">
        <View className="gap-1">
          <Text variant="subtitle">Prompt</Text>
          {createdAt ? <Text variant="muted">Saved {createdAt}</Text> : null}
        </View>
        <Text className="text-[16px] leading-7 text-[#2d2925]">{prompt}</Text>
      </Card>
      <Card className="gap-4">
        <View className="gap-1">
          <Text variant="subtitle">Selections</Text>
          <Text variant="muted">Stored with this request</Text>
        </View>
        {items.map((item) => (
          <View
            className="rounded-[18px] border border-[#ead7ca] bg-white/70 px-4 py-3"
            key={item.label}
          >
            <Text
              family="accent"
              className="text-[10px] font-semibold text-[#ff4b0a] uppercase"
            >
              {item.label}
            </Text>
            <Text className="pt-1 text-base font-semibold text-[#15130f]">
              {item.value}
            </Text>
          </View>
        ))}
      </Card>
    </View>
  );
}
