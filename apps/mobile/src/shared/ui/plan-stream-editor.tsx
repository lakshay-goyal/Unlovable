import type { GeneratedPlan, GeneratedPlanSection } from '@repo/api-client';
import { Text } from '@repo/ui-mobile';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';

export function formatPlanDocument(
  generatedPlan: GeneratedPlan | null,
  sections: GeneratedPlanSection[]
): string {
  const lines: string[] = [];

  if (generatedPlan?.title) {
    lines.push(generatedPlan.title, '');
  }

  if (generatedPlan?.summary) {
    lines.push(generatedPlan.summary, '');
  }

  for (const section of sections) {
    if (!section?.title) {
      continue;
    }

    lines.push(section.title);

    for (const item of section.items ?? []) {
      lines.push(`  • ${item}`);
    }

    lines.push('');
  }

  return lines.join('\n').trim();
}

export function PlanStreamEditor({
  generatedPlan,
  isStreaming,
  sections,
}: {
  generatedPlan: GeneratedPlan | null;
  isStreaming: boolean;
  sections: GeneratedPlanSection[];
}) {
  const scrollRef = useRef<ScrollView>(null);
  const document = formatPlanDocument(generatedPlan, sections);
  const hasContent = document.length > 0;

  useEffect(() => {
    if (hasContent) {
      scrollRef.current?.scrollToEnd({ animated: false });
    }
  }, [document, hasContent]);

  return (
    <View className="flex-1 overflow-hidden rounded-[20px] border border-[#e8e8e8] bg-white shadow-sm">
      <View className="flex-row items-center justify-between border-b border-[#f0f0f0] px-4 py-3">
        <View className="flex-row items-center gap-2">
          <View className="size-7 items-center justify-center rounded-lg bg-[#fff0e8]">
            <SymbolView
              name={{
                ios: 'doc.text',
                android: 'description',
                web: 'description',
              }}
              size={14}
              tintColor="#ff4b0a"
            />
          </View>
          <Text className="text-[14px] font-semibold text-[#15130f]">Plan</Text>
        </View>
        {isStreaming ? (
          <View className="flex-row items-center gap-2">
            <ActivityIndicator color="#ff4b0a" size="small" />
            <Text className="text-[13px] font-medium text-[#ff4b0a]">Generating...</Text>
          </View>
        ) : hasContent ? (
          <Text className="text-[13px] font-medium text-[#6b625c]">Ready for review</Text>
        ) : null}
      </View>

      <ScrollView
        ref={scrollRef}
        className="flex-1"
        contentContainerClassName="min-h-full px-4 py-4"
        showsVerticalScrollIndicator={false}
      >
        {hasContent ? (
          <Text className="text-[15px] leading-[26px] text-[#15130f]">{document}</Text>
        ) : isStreaming ? (
          <View className="gap-3 pt-2">
            <View className="h-4 w-3/5 rounded-md bg-[#f5f5f5]" />
            <View className="h-4 w-full rounded-md bg-[#f5f5f5]" />
            <View className="h-4 w-4/5 rounded-md bg-[#f5f5f5]" />
            <View className="mt-2 h-4 w-2/5 rounded-md bg-[#fff0e8]" />
          </View>
        ) : (
          <Text className="text-[15px] leading-6 text-[#6b625c]">
            Your plan will appear here as it is generated.
          </Text>
        )}

        {isStreaming && hasContent ? (
          <View className="mt-1 h-[18px] w-[2px] bg-[#ff4b0a]" />
        ) : null}
      </ScrollView>
    </View>
  );
}
