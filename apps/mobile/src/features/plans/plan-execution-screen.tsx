import type {
  GeneratedPlan,
  GeneratedPlanSection,
  PlanStreamEvent,
  PromptPlan,
  QueryValidationResult,
} from '@repo/api-client';
import { Button, Screen, Text } from '@repo/ui-mobile';
import { isActiveStatus, isTerminalStatus } from '@repo/product-formatters';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { mobileApiClient } from '@/shared/api/mobile-api';
import { getParam } from '@/shared/navigation/params';
import { routes } from '@/shared/navigation/routes';
import {
  readStoredStream,
  removeStoredStream,
  writeStoredStream,
} from '@/shared/storage/stream-storage';
import { parsePlanStreamMessage } from '@/shared/stream/parse-stream-message';
import { AppHeader } from '@/shared/ui/app-header';
import { PlanStreamEditor } from '@/shared/ui/plan-stream-editor';

const POLL_INTERVAL_MS = 2_500;

export default function ExecutionScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    id?: string | string[];
    jobId?: string | string[];
  }>();
  const planId = getParam(params.id);
  const routeJobId = getParam(params.jobId);
  const [plan, setPlan] = useState<PromptPlan | null>(null);
  const [planStatus, setPlanStatus] = useState<string>('saved');
  const [generatedPlan, setGeneratedPlan] = useState<GeneratedPlan | null>(null);
  const [planSections, setPlanSections] = useState<GeneratedPlanSection[]>([]);
  const [queryValidation, setQueryValidation] = useState<QueryValidationResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [approvalError, setApprovalError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isApproving, setIsApproving] = useState(false);
  const [planNeedsPolling, setPlanNeedsPolling] = useState(false);
  const planSocketRef = useRef<WebSocket | null>(null);
  const effectivePlanJobId = routeJobId ?? plan?.jobId ?? null;
  const currentPlanId = plan?.id ?? null;

  const hydratePlan = useCallback((nextPlan: PromptPlan | null) => {
    if (!nextPlan) {
      return;
    }

    setPlan(nextPlan);
    setPlanStatus(nextPlan.status ?? 'saved');
    setGeneratedPlan(nextPlan.generatedPlan ?? null);
    setPlanSections(nextPlan.generatedPlan?.sections ?? []);
    setQueryValidation(nextPlan.queryValidation ?? null);
    setErrorMessage(nextPlan.errorMessage ?? null);
  }, []);

  const refreshPlan = useCallback(async () => {
    if (!planId) {
      return null;
    }

    const response = await mobileApiClient.getPlanById(planId);
    const nextPlan = response.data.plan;
    hydratePlan(nextPlan);
    return nextPlan;
  }, [hydratePlan, planId]);

  const planIsReady = planStatus === 'completed' && Boolean(generatedPlan ?? plan?.generatedPlan);
  const isStreaming = isActiveStatus(planStatus) && !planIsReady;
  const canApprovePlan =
    Boolean(currentPlanId) && planIsReady && queryValidation?.isValid !== false;

  const handleApprovePlan = useCallback(async () => {
    if (!currentPlanId || isApproving) {
      return;
    }

    setIsApproving(true);
    setApprovalError(null);
    setErrorMessage(null);

    try {
      const response = await mobileApiClient.approvePlan(currentPlanId);
      const nextCodeGeneration = response.data.codeGeneration;
      const approvalJobId = response.data.jobId ?? nextCodeGeneration?.jobId ?? null;

      if (approvalJobId && response.data.stream?.url) {
        await writeStoredStream('codegen', approvalJobId, response.data.stream);
      }

      if (!nextCodeGeneration?.id) {
        throw new Error('Unable to start code generation.');
      }

      router.replace(routes.projectStatus(nextCodeGeneration.id, approvalJobId));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to start execution.';
      setApprovalError(message);
      setErrorMessage(message);
    } finally {
      setIsApproving(false);
    }
  }, [currentPlanId, isApproving, router]);

  useEffect(() => {
    let mounted = true;

    async function load() {
      if (!planId) {
        setErrorMessage('Missing plan id.');
        setIsLoading(false);
        return;
      }

      try {
        const nextPlan = await refreshPlan();

        if (!mounted) {
          return;
        }

        if (!nextPlan) {
          setErrorMessage('Plan not found.');
        }
      } catch (error) {
        if (mounted) {
          setErrorMessage(error instanceof Error ? error.message : 'Unable to load plan.');
        }
      } finally {
        if (mounted) {
          setIsLoading(false);
        }
      }
    }

    void load();

    return () => {
      mounted = false;
    };
  }, [planId, refreshPlan]);

  const handlePlanEvent = useCallback(
    (event: PlanStreamEvent) => {
      if (event.type === 'heartbeat') {
        return;
      }

      if (event.type === 'queued') {
        setPlanStatus('queued');
        return;
      }

      if (event.type === 'claimed') {
        setPlanStatus('running');
        return;
      }

      if (event.type === 'query_validation') {
        setPlanStatus('running');
        setQueryValidation(event.validation);
        return;
      }

      if (event.type === 'query_meaning' || event.type === 'query_meaning_delta') {
        setPlanStatus('running');
        return;
      }

      if (event.type === 'chunk') {
        setPlanStatus('running');
        setPlanSections((currentSections) => {
          const nextSections = [...currentSections];
          nextSections[event.chunkIndex] = event.content;
          return nextSections.filter(Boolean);
        });
        return;
      }

      if (event.type === 'completed') {
        setPlanStatus('completed');
        setGeneratedPlan(event.plan);
        setPlanSections(event.plan.sections);
        void removeStoredStream('plan', event.jobId);
        void refreshPlan();
        planSocketRef.current?.close();
        return;
      }

      if (event.type === 'error') {
        setPlanStatus('failed');
        setErrorMessage(event.message);
        void removeStoredStream('plan', event.jobId);
        planSocketRef.current?.close();
      }
    },
    [refreshPlan]
  );

  useEffect(() => {
    if (!effectivePlanJobId || !plan?.id || isTerminalStatus(planStatus)) {
      return;
    }

    let disposed = false;
    const planJobId = effectivePlanJobId;

    async function connectPlanStream() {
      const storedStream = await readStoredStream('plan', planJobId);

      if (disposed) {
        return;
      }

      if (!storedStream?.url) {
        setPlanNeedsPolling(true);
        return;
      }

      setPlanNeedsPolling(false);
      const socket = new WebSocket(storedStream.url);
      planSocketRef.current = socket;

      socket.onmessage = (message) => {
        const event = parsePlanStreamMessage(message.data);

        if (!event) {
          if (__DEV__) {
            console.warn('[plan-stream] ignored an invalid plan stream message');
          }
          return;
        }

        try {
          handlePlanEvent(event);
        } catch {
          setErrorMessage('Unable to read plan stream event.');
        }
      };

      socket.onerror = () => {
        setPlanNeedsPolling(true);
      };
    }

    void connectPlanStream();

    return () => {
      disposed = true;
      planSocketRef.current?.close();
      planSocketRef.current = null;
    };
  }, [effectivePlanJobId, handlePlanEvent, plan?.id, planStatus]);

  useEffect(() => {
    if (!planNeedsPolling || !planId || !isActiveStatus(planStatus)) {
      return;
    }

    const interval = setInterval(() => {
      void refreshPlan().catch(() => null);
    }, POLL_INTERVAL_MS);

    return () => clearInterval(interval);
  }, [planId, planNeedsPolling, planStatus, refreshPlan]);

  if (isLoading) {
    return (
      <Screen className="bg-white" contentClassName="items-center justify-center px-6">
        <ActivityIndicator color="#ff4b0a" />
        <Text className="mt-3 font-medium text-[#6b625c]">Loading plan</Text>
      </Screen>
    );
  }

  return (
    <Screen className="bg-white" contentClassName="px-5">
      <AppHeader
        leftAccessory={
          <Pressable
            accessibilityLabel="Back to home"
            accessibilityRole="button"
            className="size-11 items-center justify-center rounded-full"
            onPress={() => router.replace(routes.home)}
          >
            <SymbolView
              name={{
                ios: 'chevron.left',
                android: 'chevron_left',
                web: 'chevron_left',
              }}
              size={22}
              tintColor="#15130f"
            />
          </Pressable>
        }
        showLogo
      />

      <View className="flex-1 gap-5 pt-4">
        <View className="gap-1.5">
          <Text className="text-[26px] font-bold text-[#15130f]">
            {planIsReady ? 'Review your plan' : 'Generating your plan...'}
          </Text>
          <Text className="text-[15px] leading-[22px] text-[#6b625c]">
            {planIsReady
              ? 'Review the plan below and approve it to start building.'
              : 'Our AI is drafting a plan based on your idea.'}
          </Text>
        </View>

        <PlanStreamEditor
          generatedPlan={generatedPlan}
          isStreaming={isStreaming}
          sections={planSections}
        />

        {planIsReady && queryValidation?.isValid === false ? (
          <View className="rounded-[16px] border border-red-200 bg-red-50 px-4 py-3">
            <Text className="text-sm font-semibold text-red-700">{queryValidation.reason}</Text>
          </View>
        ) : null}

        {errorMessage ? (
          <View className="rounded-[16px] border border-red-200 bg-red-50 px-4 py-3">
            <Text className="text-sm font-semibold text-red-700" accessibilityLiveRegion="polite">
              {errorMessage}
            </Text>
          </View>
        ) : null}

        {canApprovePlan ? (
          <View className="gap-3 pb-4">
            <Button
              disabled={isApproving}
              onPress={handleApprovePlan}
              rightIcon={
                isApproving ? undefined : (
                  <SymbolView
                    name={{
                      ios: 'arrow.right',
                      android: 'arrow_forward',
                      web: 'arrow_forward',
                    }}
                    size={17}
                    tintColor="#ffffff"
                  />
                )
              }
              size="lg"
              variant="brand"
            >
              {isApproving ? 'Starting build...' : 'Approve and build'}
            </Button>
            {approvalError ? (
              <Text className="text-sm font-semibold text-red-700">{approvalError}</Text>
            ) : null}
          </View>
        ) : null}
      </View>
    </Screen>
  );
}
