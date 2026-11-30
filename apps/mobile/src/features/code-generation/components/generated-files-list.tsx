import { SymbolView } from 'expo-symbols';
import { ActivityIndicator, View } from 'react-native';

import { Text } from '@repo/ui-mobile';

import type { CodegenFileProgress } from '@repo/shared-types/generation-display-formatters/index';

export function GeneratedFilesList({ fileProgress }: { fileProgress: CodegenFileProgress }) {
  return (
    <View className="gap-3 rounded-[22px] border border-[#ead7ca] bg-white/90 p-4 shadow-sm">
      <Text className="text-[17px] font-bold text-[#15130f]">Generated files</Text>
      <View className="gap-2">
        {fileProgress.completedFilePaths.map((filePath) => (
          <View key={filePath} className="flex-row items-center gap-2.5">
            <SymbolView
              name={{
                ios: 'checkmark.circle.fill',
                android: 'check_circle',
                web: 'check_circle',
              }}
              size={16}
              tintColor="#168a4a"
            />
            <Text className="flex-1 text-[14px] leading-5 text-[#6b625c]" numberOfLines={1}>
              {filePath}
            </Text>
          </View>
        ))}
        {fileProgress.activeFilePath ? (
          <View className="flex-row items-center gap-2.5">
            <ActivityIndicator color="#ff4b0a" size="small" />
            <Text
              className="flex-1 text-[14px] leading-5 font-semibold text-[#15130f]"
              numberOfLines={1}
            >
              {fileProgress.activeFilePath}
            </Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}
