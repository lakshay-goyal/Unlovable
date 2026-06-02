import {
  buildModeLabels,
  techStackLabels,
  useAuthStore,
  useAuthStatus,
  useAuthUser,
  usePromptDraftStore,
  type BuildMode,
  type TechStack,
} from "@repo/state-management";
import type { PromptPlan } from "@repo/api-client";
import {
  BrandHeader,
  BrandBackground,
  GlassSurface,
  NativePickerMenu,
  PromptComposer,
  Screen,
  SegmentedControl,
  Text,
} from "@repo/ui-mobile";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  View,
} from "react-native";

import { authClient } from "@/features/auth/auth-client";
import { mobileApiClient } from "@/shared/api/mobile-api";
import { MobileLogo } from "@/shared/brand/mobile-logo";
import { routes } from "@/shared/navigation/routes";

const techStackOptions = Object.entries(techStackLabels).map(
  ([value, label]) => ({
    label,
    value: value as TechStack,
  }),
);

const buildModeOptions = Object.entries(buildModeLabels).map(
  ([value, label]) => ({
    label,
    value: value as BuildMode,
  }),
);

type SidebarTab = "profile" | "projects";

const sidebarTabs = [
  { label: "Profile", value: "profile" },
  { label: "Projects", value: "projects" },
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
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>("projects");
  const [projects, setProjects] = useState<PromptPlan[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(false);
  const [projectsError, setProjectsError] = useState<string | null>(null);

  useEffect(() => {
    if (authStatus === "unauthenticated") {
      router.replace(routes.auth);
    }
  }, [authStatus, router]);

  useEffect(() => {
    const showSubscription = Keyboard.addListener("keyboardDidShow", () =>
      setKeyboardVisible(true),
    );
    const hideSubscription = Keyboard.addListener("keyboardDidHide", () =>
      setKeyboardVisible(false),
    );

    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, []);

  useEffect(() => {
    if (sidebarOpen && sidebarTab === "projects") {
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
      setProjectsError(
        error instanceof Error ? error.message : "Unable to load projects.",
      );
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
      setErrorMessage("Enter what you want to build.");
      return;
    }

    if (authStatus !== "authenticated") {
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

      if (!planId) {
        setErrorMessage(response.message ?? "Unable to create your plan.");
        return;
      }

      resetDraft();
      router.push(routes.plan(planId));
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Unable to create your plan.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <BrandBackground intensity="soft">
      <Screen className="bg-transparent" contentClassName="px-5">
        <BrandHeader
          leftAccessory={
            <HeaderIconButton
              icon="line.3.horizontal"
              onPress={() => setSidebarOpen(true)}
            />
          }
          mark={<MobileLogo size={28} />}
        />

        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          className="flex-1"
        >
          <ScrollView
            contentContainerClassName="flex-grow justify-center pb-8 pt-6"
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View className="gap-7">
              <View className="items-center gap-5">
                <View className="flex-row items-center gap-2 rounded-full border border-white/80 bg-white/75 py-2 pl-2 pr-4 shadow-sm">
                  <View className="flex-row -space-x-1">
                    <View className="size-8 items-center justify-center rounded-full bg-[#fff0e8]">
                      <SymbolView
                        name={{
                          ios: "flame.fill",
                          android: "local_fire_department",
                          web: "local_fire_department",
                        }}
                        size={15}
                        tintColor="#ff4b0a"
                      />
                    </View>
                    <View className="size-8 items-center justify-center rounded-full bg-[#eef7ff]">
                      <SymbolView
                        name={{
                          ios: "paperplane.fill",
                          android: "send",
                          web: "send",
                        }}
                        size={14}
                        tintColor="#1683ff"
                      />
                    </View>
                  </View>
                  <Text className="text-sm font-semibold text-[#15130f]">
                    Power your app with connectors
                  </Text>
                  <SymbolView
                    name={{
                      ios: "arrow.right",
                      android: "arrow_forward",
                      web: "arrow_forward",
                    }}
                    size={15}
                    tintColor="#15130f"
                  />
                </View>

                <View className="items-center gap-2">
                  <Text family="accent" variant="accent">
                    Mobile agent
                  </Text>
                  <Text className="text-center text-[31px] font-bold leading-[37px] text-[#15130f]">
                    What are we building today?
                  </Text>
                </View>
              </View>

              <GlassSurface className="gap-4 p-4" tone="light">
                <NativePickerMenu
                  label="Tech stack"
                  options={techStackOptions}
                  value={techStack}
                  onValueChange={setTechStack}
                />
                <SegmentedControl
                  className="bg-[#f3e6dc]"
                  options={buildModeOptions}
                  value={mode}
                  onValueChange={setMode}
                />
                <PromptComposer
                  accessoryLeft={
                    <SymbolView
                      name={{ ios: "plus", android: "add", web: "add" }}
                      size={24}
                      tintColor="#15130f"
                    />
                  }
                  accessoryRight={
                    <View className="flex-row items-center gap-3">
                      {keyboardVisible ? (
                        <SmallIconButton
                          accessibilityLabel="Hide keyboard"
                          icon="keyboard.chevron.compact.down"
                          onPress={Keyboard.dismiss}
                        />
                      ) : null}
                      <SymbolView
                        name={{ ios: "mic.fill", android: "mic", web: "mic" }}
                        size={22}
                        tintColor="#15130f"
                      />
                    </View>
                  }
                  className="border-[#ead7ca] bg-white/95"
                  errorMessage={errorMessage}
                  loading={isSubmitting}
                  onChangeText={setPrompt}
                  onSubmit={onSubmit}
                  placeholder="Ask Unlovable to build a dashboard, auth flow, mobile app..."
                  value={prompt}
                />
              </GlassSurface>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>

        <Sidebar
          activeTab={sidebarTab}
          loading={projectsLoading}
          onClose={() => setSidebarOpen(false)}
          onProjectPress={(project) => {
            setSidebarOpen(false);
            router.push(routes.plan(project.id));
          }}
          onRefreshProjects={loadProjects}
          onSignOut={onSignOut}
          onTabChange={setSidebarTab}
          open={sidebarOpen}
          projects={projects}
          projectsError={projectsError}
          user={user}
        />
      </Screen>
    </BrandBackground>
  );
}

function HeaderIconButton({
  icon,
  onPress,
}: {
  icon: "line.3.horizontal";
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      className="size-12 items-center justify-center rounded-[18px] border border-white/80 bg-white/80 shadow-sm"
      onPress={onPress}
    >
      <SymbolView
        name={{ ios: icon, android: "menu", web: "menu" }}
        size={22}
        tintColor="#15130f"
      />
    </Pressable>
  );
}

function SmallIconButton({
  accessibilityLabel,
  icon,
  onPress,
}: {
  accessibilityLabel: string;
  icon: "keyboard.chevron.compact.down" | "xmark";
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      className="size-10 items-center justify-center rounded-full border border-[#ead7ca] bg-[#fffaf6]"
      onPress={onPress}
    >
      <SymbolView
        name={{
          ios: icon,
          android: icon === "xmark" ? "close" : "keyboard_hide",
          web: icon === "xmark" ? "close" : "keyboard_hide",
        }}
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
    <Modal
      animationType="slide"
      onRequestClose={onClose}
      transparent
      visible={open}
    >
      <View className="flex-1 flex-row bg-black/35">
        <View className="w-[84%] max-w-[360px] border-r border-[#ead7ca] bg-[#fffaf6] px-5 pb-6 pt-14 shadow-lg">
          <View className="mb-5 flex-row items-center justify-between">
            <View className="flex-row items-center gap-3">
              <MobileLogo size={27} />
              <Text className="text-[22px] font-bold text-[#15130f]">
                Unlovable
              </Text>
            </View>
            <SmallIconButton
              accessibilityLabel="Close sidebar"
              icon="xmark"
              onPress={onClose}
            />
          </View>

          <SegmentedControl
            options={sidebarTabs}
            value={activeTab}
            onValueChange={onTabChange}
          />

          <View className="mt-5 flex-1">
            {activeTab === "profile" ? (
              <ProfileTab onSignOut={onSignOut} user={user} />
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
        <Pressable
          accessibilityLabel="Close sidebar"
          className="flex-1"
          onPress={onClose}
        />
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
        .split(" ")
        .map((part) => part[0])
        .join("")
        .slice(0, 2)
        .toUpperCase()
    : "U";

  return (
    <View className="flex-1 justify-between">
      <View className="gap-4">
        <View className="items-center gap-3 rounded-[24px] border border-[#ead7ca] bg-white/80 p-5">
          <View className="size-20 items-center justify-center rounded-[28px] bg-[#15130f]">
            <Text className="text-[26px] font-bold text-white">{initials}</Text>
          </View>
          <View className="items-center gap-1">
            <Text className="text-center text-[22px] font-bold text-[#15130f]">
              {user?.name ?? "Signed in user"}
            </Text>
            <Text className="text-center text-[15px] font-medium text-[#6b625c]">
              {user?.email ?? "No email available"}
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
            ios: "rectangle.portrait.and.arrow.right",
            android: "logout",
            web: "logout",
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
      <View className="gap-4 rounded-[22px] border border-red-200 bg-red-50 p-4">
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
      <View className="rounded-[22px] border border-[#ead7ca] bg-white/80 p-5">
        <Text className="text-[18px] font-bold text-[#15130f]">
          No projects yet
        </Text>
        <Text className="mt-1 text-[15px] leading-5 text-[#6b625c]">
          Saved prompts will appear here after you create them.
        </Text>
      </View>
    );
  }

  return (
    <ScrollView
      contentContainerClassName="gap-3 pb-3"
      showsVerticalScrollIndicator={false}
    >
      {projects.map((project) => (
        <ProjectRow
          key={project.id}
          project={project}
          onPress={() => onProjectPress(project)}
        />
      ))}
    </ScrollView>
  );
}

function ProjectRow({
  onPress,
  project,
}: {
  onPress: () => void;
  project: PromptPlan;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      className="gap-2 rounded-[22px] border border-[#ead7ca] bg-white/85 p-4 shadow-sm"
      onPress={onPress}
    >
      <View className="flex-row items-center justify-between gap-3">
        <Text
          className="flex-1 text-[17px] font-bold text-[#15130f]"
          numberOfLines={1}
        >
          {project.prompt}
        </Text>
        <SymbolView
          name={{
            ios: "chevron.right",
            android: "chevron_right",
            web: "chevron_right",
          }}
          size={16}
          tintColor="#8a7c73"
        />
      </View>
      <Text className="text-sm font-medium text-[#6b625c]" numberOfLines={1}>
        {techStackLabels[project.techStack]} - {buildModeLabels[project.mode]}
      </Text>
    </Pressable>
  );
}
