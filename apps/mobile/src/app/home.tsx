import { useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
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
import { NativePickerMenu, PromptComposer, Screen, SegmentedControl, Text } from '@repo/ui-mobile';

import type { PromptPlan } from '@repo/backend-api-client';
import type { SidebarTab, SymbolName } from '@repo/shared-types/mobile/app/home';

import { authClient } from '@/features/auth/auth-client';
import { mobileApiClient } from '@/shared/api/mobile-api';
import { MobileLogo } from '@/shared/brand/mobile-logo';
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

const SUGGESTIONS = [
  {
    label: 'Build a TODO website.',
    icon: { ios: 'flame.fill', android: 'local_fire_department', web: 'local_fire_department' },
  },
  {
    label: 'Build an E-commerce website.',
    icon: { ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' },
  },
  {
    label: 'Build a SaaS landing page website.',
    icon: { ios: 'globe', android: 'language', web: 'language' },
  },
  {
    label: 'Build a Task management website.',
    icon: { ios: 'checklist', android: 'checklist', web: 'checklist' },
  },
] as const;

const sidebarTabs = [
  { label: 'Profile', value: 'profile' },
  { label: 'Projects', value: 'projects' },
] satisfies { label: string; value: SidebarTab }[];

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

      const planId = response.data.plan?.id;
      const jobId = response.data.jobId;
      const stream = response.data.stream;

      if (!planId) {
        setErrorMessage(response.message ?? 'Unable to create your plan.');
        return;
      }

      if (jobId && stream?.url) {
        await writeStoredStream('plan', jobId, stream);
      }

      resetDraft();
      router.push(routes.execution(planId, jobId));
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
                    onPress={() => setPrompt(suggestion.label)}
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

function SmallIconButton({
  accessibilityLabel,
  icon,
  onPress,
}: {
  accessibilityLabel: string;
  icon: 'xmark';
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      className="size-10 items-center justify-center rounded-full border border-[#e8e8e8] bg-white"
      onPress={onPress}
    >
      <SymbolView
        name={{ ios: icon, android: 'close', web: 'close' }}
        size={19}
        tintColor="#15130f"
      />
    </Pressable>
  );
}

function Sidebar({
  activeTab,
  loading,
  onClose,
  onProjectPress,
  onRefreshProjects,
  onSignOut,
  onTabChange,
  open,
  projects,
  projectsError,
  user,
}: {
  activeTab: SidebarTab;
  loading: boolean;
  onClose: () => void;
  onProjectPress: (project: PromptPlan) => void;
  onRefreshProjects: () => void;
  onSignOut: () => void;
  onTabChange: (tab: SidebarTab) => void;
  open: boolean;
  projects: PromptPlan[];
  projectsError: string | null;
  user: ReturnType<typeof useAuthUser>;
}) {
  return (
    <Modal animationType="slide" onRequestClose={onClose} transparent visible={open}>
      <View className="flex-1 flex-row bg-black/35">
        <View className="w-[84%] max-w-[360px] border-r border-[#e8e8e8] bg-white px-5 pt-14 pb-6 shadow-lg">
          <View className="mb-5 flex-row items-center justify-between">
            <View className="flex-row items-center gap-3">
              <MobileLogo size={27} />
              <Text className="text-[22px] font-bold text-[#15130f]">Unlovable</Text>
            </View>
            <SmallIconButton accessibilityLabel="Close sidebar" icon="xmark" onPress={onClose} />
          </View>

          <SegmentedControl options={sidebarTabs} value={activeTab} onValueChange={onTabChange} />

          <View className="mt-5 flex-1">
            {activeTab === 'profile' ? (
              <ProfileTab
                onSignOut={() => {
                  void onSignOut();
                }}
                user={user}
              />
            ) : (
              <ProjectsTab
                loading={loading}
                onProjectPress={onProjectPress}
                onRefresh={onRefreshProjects}
                projects={projects}
                projectsError={projectsError}
              />
            )}
          </View>
        </View>
        <Pressable accessibilityLabel="Close sidebar" className="flex-1" onPress={onClose} />
      </View>
    </Modal>
  );
}

function ProfileTab({
  onSignOut,
  user,
}: {
  onSignOut: () => void;
  user: ReturnType<typeof useAuthUser>;
}) {
  const initials = user?.name
    ? user.name
        .split(' ')
        .map((part) => part[0])
        .join('')
        .slice(0, 2)
        .toUpperCase()
    : 'U';

  return (
    <View className="flex-1 justify-between">
      <View className="gap-4">
        <View className="items-center gap-3 rounded-[20px] border border-[#e8e8e8] bg-[#fafafa] p-5">
          <View className="size-20 items-center justify-center rounded-[28px] bg-[#15130f]">
            <Text className="text-[26px] font-bold text-white">{initials}</Text>
          </View>
          <View className="items-center gap-1">
            <Text className="text-center text-[22px] font-bold text-[#15130f]">
              {user?.name ?? 'Signed in user'}
            </Text>
            <Text className="text-center text-[15px] font-medium text-[#6b625c]">
              {user?.email ?? 'No email available'}
            </Text>
          </View>
        </View>
      </View>

      <Pressable
        accessibilityRole="button"
        className="min-h-14 flex-row items-center justify-center gap-2 rounded-[18px] bg-[#15130f] px-4"
        onPress={onSignOut}
      >
        <SymbolView
          name={{
            ios: 'rectangle.portrait.and.arrow.right',
            android: 'logout',
            web: 'logout',
          }}
          size={18}
          tintColor="#ffffff"
        />
        <Text className="text-base font-semibold text-white">Sign out</Text>
      </Pressable>
    </View>
  );
}

function ProjectsTab({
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

function ProjectRow({ onPress, project }: { onPress: () => void; project: PromptPlan }) {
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
