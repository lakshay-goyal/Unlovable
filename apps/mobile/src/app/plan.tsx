import type { PromptPlan } from '@repo/api-client';
import {
  BrandBackground,
  Button,
  GlassSurface,
  PlanSummary,
  Screen,
  Text,
} from '@repo/ui-mobile';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';

import { mobileApiClient } from '@/shared/api/mobile-api';
import { MobileLogo } from '@/shared/brand/mobile-logo';
import {
  formatPlanDate,
  getBuildModeLabel,
  getTechStackLabel,
} from '@/shared/formatters/plan-formatters';
import { routes } from '@/shared/navigation/routes';

export default function PlanScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string }>();
  const [plan, setPlan] = useState<PromptPlan | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;

    async function loadPlan() {
      setIsLoading(true);
      setErrorMessage(null);

      try {
        const response = params.id
          ? await mobileApiClient.getPlanById(params.id)
          : await mobileApiClient.getLatestPlan();

        if (!mounted) return;
        setPlan(response.data.plan);
      } catch (error) {
        if (!mounted) return;
        setErrorMessage(
          error instanceof Error ? error.message : 'Unable to load your plan.'
        );
      } finally {
        if (mounted) {
          setIsLoading(false);
        }
      }
    }

    void loadPlan();

    return () => {
      mounted = false;
    };
  }, [params.id]);

  return (
    <BrandBackground intensity="soft">
      <Screen className="bg-transparent" contentClassName="px-6">
        <View className="h-16 flex-row items-center justify-center gap-2">
          <MobileLogo size={27} />
          <Text className="text-[23px] font-bold text-[#15130f]">
            Unlovable
          </Text>
        </View>

        <ScrollView
          contentContainerClassName="gap-5 pb-8 pt-4"
          showsVerticalScrollIndicator={false}
        >
          <View className="gap-3">
            <Text family="accent" variant="accent">
              Generated plan
            </Text>
            <Text className="text-[34px] leading-[39px] font-bold text-[#15130f]">
              Your saved request
            </Text>
            <Text className="text-[16px] leading-6 text-[#6b625c]">
              Review the selected stack and prompt before continuing into
              implementation.
            </Text>
          </View>

          {isLoading ? (
            <GlassSurface
              className="min-h-60 items-center justify-center"
              tone="light"
            >
              <ActivityIndicator color="#ff4b0a" />
            </GlassSurface>
          ) : plan ? (
            <View className="gap-4">
              <PlanSummary
                createdAt={formatPlanDate(plan.createdAt)}
                items={[
                  {
                    label: 'Tech stack',
                    value: getTechStackLabel(plan.techStack),
                  },
                  { label: 'Mode', value: getBuildModeLabel(plan.mode) },
                  { label: 'Request ID', value: plan.id },
                ]}
                prompt={plan.prompt}
              />
              <GlassSurface className="gap-3" tone="dark">
                <View className="flex-row items-center gap-3">
                  <View className="size-10 items-center justify-center rounded-[14px] bg-white/10">
                    <SymbolView
                      name={{
                        ios: 'checkmark.seal.fill',
                        android: 'check_circle',
                        web: 'check_circle',
                      }}
                      size={20}
                      tintColor="#ffb18a"
                    />
                  </View>
                  <View className="flex-1">
                    <Text className="text-[16px] font-bold text-white">
                      Ready for agent planning
                    </Text>
                    <Text className="text-sm leading-5 text-white/70">
                      The backend has stored this request and can retrieve it
                      for the next build step.
                    </Text>
                  </View>
                </View>
              </GlassSurface>
            </View>
          ) : (
            <GlassSurface className="gap-4" tone="light">
              <Text variant="subtitle">No saved request found</Text>
              <Text className="text-[#6b625c]">
                Start from the home screen to create a plan.
              </Text>
            </GlassSurface>
          )}

          {errorMessage ? (
            <View className="rounded-[16px] border border-red-200 bg-red-50 px-4 py-3">
              <Text
                className="text-sm font-medium text-red-700"
                accessibilityLiveRegion="polite"
              >
                {errorMessage}
              </Text>
            </View>
          ) : null}

          <Button
            onPress={() => router.replace(routes.home)}
            rightIcon={
              <SymbolView
                name={{
                  ios: 'arrow.right',
                  android: 'arrow_forward',
                  web: 'arrow_forward',
                }}
                size={17}
                tintColor="#ffffff"
              />
            }
            size="lg"
          >
            Back to home
          </Button>
        </ScrollView>
      </Screen>
    </BrandBackground>
  );
}
