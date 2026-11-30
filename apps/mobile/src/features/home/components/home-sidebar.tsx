import { Modal, Pressable, View } from 'react-native';

import { SegmentedControl, Text } from '@repo/ui-mobile';

import { ProfileTab } from './profile-tab';
import { ProjectsTab } from './projects-tab';
import { SmallIconButton } from './small-icon-button';

import type { PromptPlan } from '@repo/backend-api-client';
import type { useAuthUser } from '@repo/client-state';
import type { SidebarTab } from '@repo/shared-types/mobile/features/home/home-screen';

import { MobileLogo } from '@/shared/brand/mobile-logo';

const sidebarTabs = [
  { label: 'Profile', value: 'profile' },
  { label: 'Projects', value: 'projects' },
] satisfies { label: string; value: SidebarTab }[];

export function Sidebar({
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
