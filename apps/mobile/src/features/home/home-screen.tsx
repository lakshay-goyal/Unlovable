import { useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  View,
} from 'react-native';

import {
  buildModeLabels,
  techStackLabels,
  useAuthStore,
  useAuthStatus,
  useAuthUser,
  usePromptDraftStore,
  type BuildMode,
  type TechStack,
} from '@repo/client-state';
import { NativePickerMenu, PromptComposer, Screen, Text } from '@repo/ui-mobile';
import { MOBILE_HOME_SUGGESTIONS as SUGGESTIONS } from '@repo/utils/constants/clients/mobile';

import { Sidebar } from './components/home-sidebar';
import { resolvePlanSubmission } from './utils/resolve-plan-submission';

import type { PromptPlan } from '@repo/backend-api-client';
import type { SidebarTab, SymbolName } from '@repo/shared-types/mobile/features/home/home-screen';

import { authClient } from '@/features/auth/auth-client';
import { mobileApiClient } from '@/shared/api/mobile-api';
import { routes } from '@/shared/navigation/routes';
import { writeStoredStream } from '@/shared/storage/stream-storage';
import { AppHeader } from '@/shared/ui/app-header';

const techStackOptions = Object.entries(techStackLabels).map(([value, label]) => ({
  label,
  value: value as TechStack,
}));

const modeOptions = Object.entries(buildModeLabels).map(([value, label]) => ({
  label,
  value: value as BuildMode,
}));

export default function HomeScreen() {
  const router = useRouter();
  const authStatus = useAuthStatus();
  const user = useAuthUser();
  const clearAuthState = useAuthStore((state) => state.clearAuthState);
  const prompt = usePromptDraftStore((state) => state.prompt);
  const techStack = usePromptDraftStore((state) => state.techStack);
  const mode = usePromptDraftStore((state) => state.mode);
  const isSubmitting = usePromptDraftStore((state) => state.isSubmitting);
  const errorMessage = usePromptDraftStore((state) => state.errorMessage);
  const setPrompt = usePromptDraftStore((state) => state.setPrompt);
  const setTechStack = usePromptDraftStore((state) => state.setTechStack);
  const setMode = usePromptDraftStore((state) => state.setMode);
  const setSubmitting = usePromptDraftStore((state) => state.setSubmitting);
  const setErrorMessage = usePromptDraftStore((state) => state.setErrorMessage);
  const resetDraft = usePromptDraftStore((state) => state.resetDraft);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('projects');
  const [projects, setProjects] = useState<PromptPlan[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(false);
  const [projectsError, setProjectsError] = useState<string | null>(null);

  useEffect(() => {
    if (authStatus === 'unauthenticated') {
      router.replace(routes.auth);
    }
  }, [authStatus, router]);

  useEffect(() => {
    if (sidebarOpen && sidebarTab === 'projects') {
      void loadProjects();
    }
  }, [sidebarOpen, sidebarTab]);

  async function loadProjects() {
    setProjectsLoading(true);
    setProjectsError(null);

    try {
      const response = await mobileApiClient.getPlans();
      setProjects(response.data.plans);
    } catch (error) {
      setProjectsError(error instanceof Error ? error.message : 'Unable to load projects.');
    } finally {
      setProjectsLoading(false);
    }
  }

  async function onSignOut() {
    try {
      await authClient.signOut();
    } finally {
      clearAuthState();
      setSidebarOpen(false);
      router.replace(routes.auth);
    }
  }

  async function onSubmit() {
    const trimmedPrompt = prompt.trim();
    setErrorMessage(null);

    if (!trimmedPrompt) {
      setErrorMessage('Enter what you want to build.');
      return;
    }

    if (authStatus !== 'authenticated') {
      router.replace(routes.auth);
      return;
    }

    Keyboard.dismiss();
    setSubmitting(true);

    try {
      const response = await mobileApiClient.createPlan({
        prompt: trimmedPrompt,
        techStack,
        mode,
      });

      const submission = resolvePlanSubmission(mode, response);

      if (submission.kind === 'error') {
        setErrorMessage(submission.message);
        return;
      }

      if (submission.kind === 'code-generation') {
        if (submission.jobId && submission.stream) {
          await writeStoredStream('codegen', submission.jobId, submission.stream);
        }

        resetDraft();
        router.push(routes.projectStatus(submission.codeGenerationId, submission.jobId));
        return;
      }

      if (submission.jobId && submission.stream) {
        await writeStoredStream('plan', submission.jobId, submission.stream);
      }

      resetDraft();
      router.push(routes.execution(submission.planId, submission.jobId));
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Unable to create your plan.');
    } finally {
      setSubmitting(false);
    }
  }

  function openHistory() {
    setSidebarTab('projects');
    setSidebarOpen(true);
  }

  return (
    <Screen className="bg-white" contentClassName="px-5">
      <AppHeader
        onHistoryPress={openHistory}
        onMenuPress={() => {
          setSidebarTab('profile');
          setSidebarOpen(true);
        }}
      />

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        className="flex-1"
      >
        <ScrollView
          contentContainerClassName="flex-grow pb-8 pt-2"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View className="gap-8">
            <View className="items-center gap-4 pt-2">
              <View className="flex-row items-center gap-1.5 rounded-full border border-[#f0e8e0] bg-[#fffaf6] px-3 py-1.5">
                <SymbolView
                  name={{ ios: 'wand.and.stars', android: 'auto_fix_high', web: 'auto_fix_high' }}
                  size={13}
                  tintColor="#ff4b0a"
                />
                <Text className="text-[13px] font-medium text-[#6b625c]">
                  Build and ship faster with AI
                </Text>
              </View>

              <View className="items-center gap-3 px-2">
                <Text className="text-center text-[32px] leading-[38px] font-bold text-[#15130f]">
                  Bring your{'\n'}
                  <Text className="text-[32px] leading-[38px] font-bold text-[#ff4b0a]">
                    ideas to life
                  </Text>
                </Text>
                <Text className="max-w-[300px] text-center text-[15px] leading-[22px] text-[#6b625c]">
                  Describe what you want to build and watch it come to life. From idea to working
                  app in minutes.
                </Text>
                <View className="flex-row items-center gap-1.5 rounded-full bg-[#f5f5f5] px-3 py-1">
                  <SymbolView
                    name={{
                      ios: 'chevron.left.forwardslash.chevron.right',
                      android: 'code',
                      web: 'code',
                    }}
                    size={12}
                    tintColor="#6b625c"
                  />
                  <Text className="text-[12px] font-medium text-[#6b625c]">
                    It&apos;s also open source
                  </Text>
                </View>
              </View>
            </View>

            <View className="gap-3">
              <PromptComposer
                accessoryLeft={
                  <>
                    <NativePickerMenu
                      className="min-w-[100px] flex-1"
                      options={techStackOptions}
                      size="compact"
                      value={techStack}
                      onValueChange={setTechStack}
                    />
                    <NativePickerMenu
                      className="min-w-[80px] flex-1"
                      options={modeOptions}
                      size="compact"
                      value={mode}
                      onValueChange={setMode}
                    />
                  </>
                }
                className="border-[#e8e8e8] bg-white shadow-md"
                errorMessage={errorMessage}
                loading={isSubmitting}
                onChangeText={setPrompt}
                onSubmit={() => {
                  void onSubmit();
                }}
                placeholder="Describe your idea..."
                value={prompt}
              />
            </View>

            <View className="gap-3">
              <Text className="text-[14px] font-semibold text-[#15130f]">Try these ideas</Text>
              <View className="flex-row flex-wrap gap-2.5">
                {SUGGESTIONS.map((suggestion) => (
                  <Pressable
                    accessibilityRole="button"
                    className="flex-row items-center gap-2 rounded-full border border-[#e8e8e8] bg-white px-3.5 py-2.5 shadow-sm"
                    key={suggestion.label}
                    onPress={() => setPrompt(suggestion.prompt)}
                  >
                    <SymbolView
                      name={suggestion.icon as SymbolName}
                      size={15}
                      tintColor="#ff4b0a"
                    />
                    <Text className="text-[13px] font-medium text-[#15130f]">
                      {suggestion.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <Sidebar
        activeTab={sidebarTab}
        loading={projectsLoading}
        onClose={() => setSidebarOpen(false)}
        onProjectPress={(project) => {
          setSidebarOpen(false);
          router.push(routes.execution(project.id, project.jobId));
        }}
        onRefreshProjects={() => {
          void loadProjects();
        }}
        onSignOut={() => {
          void onSignOut();
        }}
        onTabChange={setSidebarTab}
        open={sidebarOpen}
        projects={projects}
        projectsError={projectsError}
        user={user}
      />
    </Screen>
  );
}
