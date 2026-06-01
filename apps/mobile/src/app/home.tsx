import {
  buildModeLabels,
  techStackLabels,
  useAuthStatus,
  usePromptDraftStore,
  type BuildMode,
  type TechStack,
} from '@repo/state-management';
import {
  BrandHeader,
  BrandBackground,
  GlassSurface,
  NativePickerMenu,
  PromptComposer,
  Screen,
  SegmentedControl,
  Text,
} from '@repo/ui-mobile';
import { useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect } from 'react';
import { Pressable, View } from 'react-native';

import { mobileApiClient } from '@/shared/api/mobile-api';
import { MobileLogo } from '@/shared/brand/mobile-logo';
import { routes } from '@/shared/navigation/routes';

const techStackOptions = Object.entries(techStackLabels).map(([value, label]) => ({
  label,
  value: value as TechStack,
}));

const buildModeOptions = Object.entries(buildModeLabels).map(([value, label]) => ({
  label,
  value: value as BuildMode,
}));

export default function HomeScreen() {
  const router = useRouter();
  const authStatus = useAuthStatus();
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

  useEffect(() => {
    if (authStatus === 'unauthenticated') {
      router.replace(routes.auth);
    }
  }, [authStatus, router]);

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

    setSubmitting(true);

    try {
      const response = await mobileApiClient.createPlan({
        prompt: trimmedPrompt,
        techStack,
        mode,
      });

      const planId = response.data.plan?.id;

      if (!planId) {
        setErrorMessage(response.message ?? 'Unable to create your plan.');
        return;
      }

      resetDraft();
      router.push(routes.plan(planId));
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Unable to create your plan.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <BrandBackground intensity="soft">
      <Screen className="bg-transparent" contentClassName="px-5">
        <BrandHeader
          leftAccessory={<IconButton icon="line.3.horizontal" onPress={() => {}} />}
          mark={<MobileLogo size={28} />}
        />

        <View className="flex-1 justify-center pb-16">
          <View className="gap-7">
            <View className="items-center gap-5">
              <View className="flex-row items-center gap-2 rounded-full border border-white/80 bg-white/75 py-2 pl-2 pr-4 shadow-sm">
                <View className="flex-row -space-x-1">
                  <View className="size-8 items-center justify-center rounded-full bg-[#fff0e8]">
                    <SymbolView name={{ ios: 'flame.fill', android: 'local_fire_department', web: 'local_fire_department' }} size={15} tintColor="#ff4b0a" />
                  </View>
                  <View className="size-8 items-center justify-center rounded-full bg-[#eef7ff]">
                    <SymbolView name={{ ios: 'paperplane.fill', android: 'send', web: 'send' }} size={14} tintColor="#1683ff" />
                  </View>
                </View>
                <Text className="text-sm font-semibold text-[#15130f]">Power your app with connectors</Text>
                <SymbolView name={{ ios: 'arrow.right', android: 'arrow_forward', web: 'arrow_forward' }} size={15} tintColor="#15130f" />
              </View>

              <View className="items-center gap-2">
                <Text family="accent" variant="accent">Mobile agent</Text>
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
                  <SymbolView name={{ ios: 'plus', android: 'add', web: 'add' }} size={24} tintColor="#15130f" />
                }
                accessoryRight={
                  <SymbolView name={{ ios: 'mic.fill', android: 'mic', web: 'mic' }} size={22} tintColor="#15130f" />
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
        </View>
      </Screen>
    </BrandBackground>
  );
}

function IconButton({ icon, onPress }: { icon: 'line.3.horizontal'; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      className="size-12 items-center justify-center rounded-[18px] border border-white/80 bg-white/80 shadow-sm"
      onPress={onPress}
    >
      <SymbolView name={{ ios: icon, android: 'menu', web: 'menu' }} size={22} tintColor="#15130f" />
    </Pressable>
  );
}
