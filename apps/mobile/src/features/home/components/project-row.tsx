import { SymbolView } from 'expo-symbols';
import { Pressable, View } from 'react-native';

import { buildModeLabels, techStackLabels } from '@repo/client-state';
import { Text } from '@repo/ui-mobile';

import type { PromptPlan } from '@repo/backend-api-client';

export function ProjectRow({ onPress, project }: { onPress: () => void; project: PromptPlan }) {
  return (
    <Pressable
      accessibilityRole="button"
      className="gap-2 rounded-[18px] border border-[#e8e8e8] bg-white p-4 shadow-sm"
      onPress={onPress}
    >
      <View className="flex-row items-center justify-between gap-3">
        <Text className="flex-1 text-[17px] font-bold text-[#15130f]" numberOfLines={1}>
          {project.prompt}
        </Text>
        <SymbolView
          name={{
            ios: 'chevron.right',
            android: 'chevron_right',
            web: 'chevron_right',
          }}
          size={16}
          tintColor="#8a7c73"
        />
      </View>
      <Text className="text-sm font-medium text-[#6b625c]" numberOfLines={1}>
        {techStackLabels[project.techStack]} · {buildModeLabels[project.mode]}
      </Text>
    </Pressable>
  );
}
