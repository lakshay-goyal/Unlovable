import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';

import { Text } from '@repo/ui-mobile';

import { ProjectRow } from './project-row';

import type { PromptPlan } from '@repo/backend-api-client';
export function ProjectsTab({
  loading,
  onProjectPress,
  onRefresh,
  projects,
  projectsError,
}: {
  loading: boolean;
  onProjectPress: (project: PromptPlan) => void;
  onRefresh: () => void;
  projects: PromptPlan[];
  projectsError: string | null;
}) {
  if (loading) {
    return (
      <View className="flex-1 items-center justify-center gap-3">
        <ActivityIndicator color="#ff4b0a" />
        <Text className="font-medium text-[#6b625c]">Loading projects</Text>
      </View>
    );
  }

  if (projectsError) {
    return (
      <View className="gap-4 rounded-[20px] border border-red-200 bg-red-50 p-4">
        <Text className="font-semibold text-red-700">{projectsError}</Text>
        <Pressable
          accessibilityRole="button"
          className="min-h-11 items-center justify-center rounded-[16px] bg-white"
          onPress={onRefresh}
        >
          <Text className="font-semibold text-[#15130f]">Try again</Text>
        </Pressable>
      </View>
    );
  }

  if (!projects.length) {
    return (
      <View className="rounded-[20px] border border-[#e8e8e8] bg-[#fafafa] p-5">
        <Text className="text-[18px] font-bold text-[#15130f]">No projects yet</Text>
        <Text className="mt-1 text-[15px] leading-5 text-[#6b625c]">
          Saved prompts will appear here after you create them.
        </Text>
      </View>
    );
  }

  return (
    <ScrollView contentContainerClassName="gap-3 pb-3" showsVerticalScrollIndicator={false}>
      {projects.map((project) => (
        <ProjectRow key={project.id} project={project} onPress={() => onProjectPress(project)} />
      ))}
    </ScrollView>
  );
}
