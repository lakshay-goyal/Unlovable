import type {
  GeneratedPlan,
  GeneratedPlanSection,
  PlanStreamEvent,
  PromptPlan,
  QueryValidationResult,
} from "@repo/api-client";
import {
  BrandBackground,
  Button,
  GlassSurface,
  Screen,
  Text,
} from "@repo/ui-mobile";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import type { ComponentProps } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native";
import Animated, { FadeInDown, Layout } from "react-native-reanimated";

import { mobileApiClient } from "@/shared/api/mobile-api";
import { MobileLogo } from "@/shared/brand/mobile-logo";
import {
  formatPlanDate,
  getTechStackLabel,
} from "@/shared/formatters/plan-formatters";
import { routes } from "@/shared/navigation/routes";
import {
  readStoredStream,
  removeStoredStream,
  writeStoredStream,
} from "@/shared/storage/stream-storage";

type StageState = "running" | "done" | "error";

type StageCard = {
  id: string;
  title: string;
  description: string;
  state: StageState;
  icon: {
    ios: string;
    android: string;
    web: string;
  };
};

type SymbolName = ComponentProps<typeof SymbolView>["name"];

const POLL_INTERVAL_MS = 2_500;

function getParam(value?: string | string[]) {
  return Array.isArray(value) ? value[0] : value;
}

function getPlanStatusLabel(status?: string | null) {
  switch (status) {
    case "queued":
      return "Plan queued";
    case "assigned":
    case "running":
      return "Planning";
    case "completed":
      return "Plan ready";
    case "failed":
      return "Plan failed";
    default:
      return "Preparing";
  }
}

function isActiveStatus(status?: string | null) {
  return status === "queued" || status === "assigned" || status === "running";
}

function isTerminalStatus(status?: string | null) {
  return status === "completed" || status === "failed";
}

export default function ExecutionScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    id?: string | string[];
    jobId?: string | string[];
  }>();
  const planId = getParam(params.id);
  const routeJobId = getParam(params.jobId);
  const [plan, setPlan] = useState<PromptPlan | null>(null);
  const [planStatus, setPlanStatus] = useState<string>("saved");
  const [generatedPlan, setGeneratedPlan] = useState<GeneratedPlan | null>(
    null,
  );
  const [planSections, setPlanSections] = useState<GeneratedPlanSection[]>([]);
  const [queryValidation, setQueryValidation] =
    useState<QueryValidationResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [approvalError, setApprovalError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isApproving, setIsApproving] = useState(false);
  const [planNeedsPolling, setPlanNeedsPolling] = useState(false);
  const [cards, setCards] = useState<StageCard[]>([
    {
      id: "submit",
      title: "Request received",
      description: "Sending your prompt to the planning worker.",
      state: "running",
      icon: { ios: "paperplane.fill", android: "send", web: "send" },
    },
  ]);
  const planSocketRef = useRef<WebSocket | null>(null);
  const effectivePlanJobId = routeJobId ?? plan?.jobId ?? null;
  const currentPlanId = plan?.id ?? null;

  const headline = useMemo(() => {
    if (isApproving) {
      return "Starting build";
    }

    return getPlanStatusLabel(planStatus);
  }, [isApproving, planStatus]);

  const addCard = useCallback((card: StageCard) => {
    setCards((currentCards) => {
      const existingIndex = currentCards.findIndex(
        (currentCard) => currentCard.id === card.id,
      );

      if (existingIndex === -1) {
        return [...currentCards, card].slice(-10);
      }

      const nextCards = [...currentCards];
      nextCards[existingIndex] = card;
      return nextCards;
    });
  }, []);

  const hydratePlan = useCallback((nextPlan: PromptPlan | null) => {
    if (!nextPlan) {
      return;
    }

    setPlan(nextPlan);
    setPlanStatus(nextPlan.status ?? "saved");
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

  const planIsReady =
    planStatus === "completed" && Boolean(generatedPlan ?? plan?.generatedPlan);
  const canApprovePlan =
    Boolean(currentPlanId) && planIsReady && queryValidation?.isValid !== false;

  const handleApprovePlan = useCallback(async () => {
    if (!currentPlanId || isApproving) {
      return;
    }

    setIsApproving(true);
    setApprovalError(null);
    setErrorMessage(null);
    addCard({
      id: "approval",
      title: "Starting project generation",
      description: "Approved plan sent to the code generation queue.",
      state: "running",
      icon: { ios: "hammer.fill", android: "construction", web: "construction" },
    });

    try {
      const response = await mobileApiClient.approvePlan(currentPlanId);
      const nextCodeGeneration = response.data.codeGeneration;
      const approvalJobId =
        response.data.jobId ?? nextCodeGeneration?.jobId ?? null;

      if (approvalJobId && response.data.stream?.url) {
        await writeStoredStream("codegen", approvalJobId, response.data.stream);
      }

      if (!nextCodeGeneration?.id) {
        throw new Error("Unable to start code generation.");
      }

      router.replace(
        routes.projectStatus(nextCodeGeneration.id, approvalJobId),
      );
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unable to start execution.";
      setApprovalError(message);
      setErrorMessage(message);
      addCard({
        id: "approval-error",
        title: "Generation could not start",
        description: message,
        state: "error",
        icon: { ios: "xmark.octagon.fill", android: "error", web: "error" },
      });
    } finally {
      setIsApproving(false);
    }
  }, [addCard, currentPlanId, isApproving, router]);

  useEffect(() => {
    let mounted = true;

    async function load() {
      if (!planId) {
        setErrorMessage("Missing plan id.");
        setIsLoading(false);
        return;
      }

      try {
        const nextPlan = await refreshPlan();

        if (!mounted) {
          return;
        }

        if (!nextPlan) {
          setErrorMessage("Plan not found.");
        }
      } catch (error) {
        if (mounted) {
          setErrorMessage(
            error instanceof Error ? error.message : "Unable to load plan.",
          );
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
      if (event.type === "heartbeat") {
        return;
      }

      if (event.type === "queued") {
        setPlanStatus("queued");
        addCard({
          id: "plan-queued",
          title: "Queued for planning",
          description: event.message ?? "Waiting for a planning worker.",
          state: "running",
          icon: { ios: "tray.full.fill", android: "inventory_2", web: "inventory_2" },
        });
        return;
      }

      if (event.type === "claimed") {
        setPlanStatus("running");
        addCard({
          id: "plan-claimed",
          title: "Planner assigned",
          description: event.message,
          state: "running",
          icon: { ios: "person.crop.circle.badge.checkmark", android: "person_check", web: "person_check" },
        });
        return;
      }

      if (event.type === "query_validation") {
        setPlanStatus("running");
        setQueryValidation(event.validation);
        addCard({
          id: "query-validation",
          title: event.validation.isValid ? "Prompt validated" : "Prompt blocked",
          description: event.validation.reason,
          state: event.validation.isValid ? "done" : "error",
          icon: { ios: "checkmark.shield.fill", android: "verified", web: "verified" },
        });
        return;
      }

      if (event.type === "query_meaning" || event.type === "query_meaning_delta") {
        setPlanStatus("running");
        addCard({
          id: "query-meaning",
          title: "Intent clarified",
          description:
            event.type === "query_meaning"
              ? event.meaning.conciseSummary
              : "Refining the build request before planning.",
          state: "done",
          icon: { ios: "text.magnifyingglass", android: "manage_search", web: "manage_search" },
        });
        return;
      }

      if (event.type === "chunk") {
        setPlanStatus("running");
        setPlanSections((currentSections) => {
          const nextSections = [...currentSections];
          nextSections[event.chunkIndex] = event.content;
          return nextSections.filter(Boolean);
        });
        addCard({
          id: `plan-section-${event.chunkIndex}`,
          title: event.content.title,
          description: `${event.content.items.length} plan notes prepared.`,
          state: "done",
          icon: { ios: "list.bullet.clipboard.fill", android: "checklist", web: "checklist" },
        });
        return;
      }

      if (event.type === "completed") {
        setPlanStatus("completed");
        setGeneratedPlan(event.plan);
        setPlanSections(event.plan.sections);
        addCard({
          id: "plan-completed",
          title: "Plan ready",
          description: event.plan.summary,
          state: "done",
          icon: { ios: "checkmark.seal.fill", android: "task_alt", web: "task_alt" },
        });
        void removeStoredStream("plan", event.jobId);
        void refreshPlan();
        planSocketRef.current?.close();
        return;
      }

      if (event.type === "error") {
        setPlanStatus("failed");
        setErrorMessage(event.message);
        addCard({
          id: "plan-error",
          title: "Planning failed",
          description: event.message,
          state: "error",
          icon: { ios: "xmark.octagon.fill", android: "error", web: "error" },
        });
        void removeStoredStream("plan", event.jobId);
        planSocketRef.current?.close();
      }
    },
    [addCard, refreshPlan],
  );

  useEffect(() => {
    if (!effectivePlanJobId || !plan?.id || isTerminalStatus(planStatus)) {
      return;
    }

    let disposed = false;
    const planJobId = effectivePlanJobId;

    async function connectPlanStream() {
      const storedStream = await readStoredStream("plan", planJobId);

      if (disposed) {
        return;
      }

      if (!storedStream?.url) {
        setPlanNeedsPolling(true);
        addCard({
          id: "restore-plan",
          title: "Restoring plan progress",
          description: "Live stream metadata is unavailable, so mobile is reading saved backend status.",
          state: "running",
          icon: { ios: "arrow.triangle.2.circlepath", android: "sync", web: "sync" },
        });
        return;
      }

      setPlanNeedsPolling(false);
      const socket = new WebSocket(storedStream.url);
      planSocketRef.current = socket;

      socket.onopen = () => {
        addCard({
          id: "plan-stream",
          title: "Planning stream connected",
          description: "Watching the agent generate and validate the plan.",
          state: "running",
          icon: { ios: "dot.radiowaves.left.and.right", android: "wifi", web: "wifi" },
        });
      };

      socket.onmessage = (message) => {
        try {
          const event = JSON.parse(message.data as string) as PlanStreamEvent;
          handlePlanEvent(event);
        } catch {
          setErrorMessage("Unable to read plan stream event.");
        }
      };

      socket.onerror = () => {
        setPlanNeedsPolling(true);
        addCard({
          id: "plan-stream-error",
          title: "Plan stream interrupted",
          description: "Continuing from saved backend progress.",
          state: "running",
          icon: { ios: "exclamationmark.arrow.triangle.2.circlepath", android: "sync_problem", web: "sync_problem" },
        });
      };
    }

    void connectPlanStream();

    return () => {
      disposed = true;
      planSocketRef.current?.close();
      planSocketRef.current = null;
    };
  }, [addCard, effectivePlanJobId, handlePlanEvent, plan?.id, planStatus]);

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
      <BrandBackground intensity="soft">
        <Screen className="bg-transparent" contentClassName="items-center justify-center px-6">
          <ActivityIndicator color="#ff4b0a" />
          <Text className="mt-3 font-medium text-[#6b625c]">Loading plan</Text>
        </Screen>
      </BrandBackground>
    );
  }

  return (
    <BrandBackground intensity="soft">
      <Screen className="bg-transparent" contentClassName="px-5">
        <View className="h-16 flex-row items-center justify-between">
          <Pressable
            accessibilityLabel="Back to home"
            accessibilityRole="button"
            className="size-11 items-center justify-center rounded-[16px] border border-white/80 bg-white/80"
            onPress={() => router.replace(routes.home)}
          >
            <SymbolView
              name={{ ios: "chevron.left", android: "chevron_left", web: "chevron_left" }}
              size={20}
              tintColor="#15130f"
            />
          </Pressable>
          <View className="flex-row items-center gap-2">
            <MobileLogo size={25} />
            <Text className="text-[21px] font-bold text-[#15130f]">Unlovable</Text>
          </View>
          <View className="w-11" />
        </View>

        <ScrollView contentContainerClassName="gap-5 pb-8 pt-4" showsVerticalScrollIndicator={false}>
          <View className="gap-3">
            <Text family="accent" variant="accent">Plan generation</Text>
            <Text className="text-[34px] font-bold leading-[39px] text-[#15130f]">
              {headline}
            </Text>
            <Text className="text-[16px] leading-6 text-[#6b625c]">
              Review the generated plan here. Project generation starts on a separate status screen after approval.
            </Text>
          </View>

          {plan ? (
            <GlassSurface className="gap-3" tone="light">
              <View className="flex-row items-start justify-between gap-3">
                <View className="flex-1 gap-1">
                  <Text className="text-[17px] font-bold text-[#15130f]" numberOfLines={2}>
                    {plan.prompt}
                  </Text>
                  <Text className="text-sm font-medium text-[#6b625c]">
                    {getTechStackLabel(plan.techStack)} · saved {formatPlanDate(plan.createdAt)}
                  </Text>
                </View>
                <StatusPill state={errorMessage ? "error" : planIsReady ? "done" : "running"} />
              </View>
            </GlassSurface>
          ) : null}

          {generatedPlan ? (
            <GlassSurface className="gap-2" tone="warm">
              <Text className="text-[18px] font-bold text-[#15130f]">{generatedPlan.title}</Text>
              <Text className="text-[15px] leading-5 text-[#6b625c]">{generatedPlan.summary}</Text>
              {planSections.length > 0 ? (
                <View className="gap-3 pt-2">
                  {planSections.map((section, sectionIndex) => (
                    <View
                      className="gap-1 border-t border-[#ead7ca] pt-3"
                      key={`${section.title}-${sectionIndex}`}
                    >
                      <Text className="text-[15px] font-bold text-[#15130f]">
                        {section.title}
                      </Text>
                      {section.items.slice(0, 4).map((item, itemIndex) => (
                        <Text
                          className="text-[14px] leading-5 text-[#6b625c]"
                          key={`${item}-${itemIndex}`}
                        >
                          {item}
                        </Text>
                      ))}
                    </View>
                  ))}
                </View>
              ) : null}
              <Text family="accent" className="text-[10px] font-semibold uppercase text-[#ff4b0a]">
                {planSections.length} plan sections prepared
              </Text>
            </GlassSurface>
          ) : null}

          {planIsReady && queryValidation?.isValid === false ? (
            <View className="rounded-[18px] border border-red-200 bg-red-50 px-4 py-3">
              <Text className="text-sm font-semibold text-red-700">
                {queryValidation.reason}
              </Text>
            </View>
          ) : null}

          {canApprovePlan ? (
            <GlassSurface className="gap-3" tone="light">
              <View className="flex-row items-start gap-3">
                <View className="size-11 items-center justify-center rounded-[16px] bg-[#15130f]">
                  <SymbolView
                    name={{ ios: "checkmark.seal.fill", android: "task_alt", web: "task_alt" }}
                    size={20}
                    tintColor="#ffffff"
                  />
                </View>
                <View className="flex-1 gap-1">
                  <Text className="text-[18px] font-bold text-[#15130f]">
                    Approve this plan
                  </Text>
                  <Text className="text-[15px] leading-5 text-[#6b625c]">
                    The next screen will show project generation status and preview setup.
                  </Text>
                </View>
              </View>
              <Button
                disabled={isApproving}
                onPress={handleApprovePlan}
                rightIcon={
                  isApproving ? undefined : (
                    <SymbolView
                      name={{ ios: "arrow.right", android: "arrow_forward", web: "arrow_forward" }}
                      size={17}
                      tintColor="#ffffff"
                    />
                  )
                }
                size="lg"
                variant="brand"
              >
                {isApproving ? "Starting..." : "Approve and build"}
              </Button>
              {approvalError ? (
                <Text className="text-sm font-semibold text-red-700">
                  {approvalError}
                </Text>
              ) : null}
            </GlassSurface>
          ) : null}

          <View className="gap-3">
            {cards.map((card, index) => (
              <Animated.View
                entering={FadeInDown.delay(Math.min(index * 45, 260))}
                key={card.id}
                layout={Layout.springify().damping(18)}
              >
                <ProgressCard card={card} />
              </Animated.View>
            ))}
          </View>

          {errorMessage ? (
            <View className="rounded-[18px] border border-red-200 bg-red-50 px-4 py-3">
              <Text className="text-sm font-semibold text-red-700" accessibilityLiveRegion="polite">
                {errorMessage}
              </Text>
            </View>
          ) : null}
        </ScrollView>
      </Screen>
    </BrandBackground>
  );
}

function ProgressCard({ card }: { card: StageCard }) {
  const tint =
    card.state === "done"
      ? "#168a4a"
      : card.state === "error"
        ? "#c62828"
        : "#ff4b0a";
  const background =
    card.state === "done"
      ? "bg-[#ecfff4]"
      : card.state === "error"
        ? "bg-red-50"
        : "bg-white/90";

  return (
    <View className={`flex-row gap-3 rounded-[22px] border border-[#ead7ca] p-4 shadow-sm ${background}`}>
      <View className="size-11 items-center justify-center rounded-[16px] bg-[#15130f]">
        <SymbolView name={card.icon as SymbolName} size={20} tintColor="#ffffff" />
      </View>
      <View className="flex-1 gap-1">
        <View className="flex-row items-center justify-between gap-3">
          <Text className="flex-1 text-[17px] font-bold text-[#15130f]">
            {card.title}
          </Text>
          {card.state === "running" ? (
            <ActivityIndicator color={tint} size="small" />
          ) : (
            <SymbolView
              name={{
                ios: card.state === "done" ? "checkmark.circle.fill" : "xmark.octagon.fill",
                android: card.state === "done" ? "check_circle" : "error",
                web: card.state === "done" ? "check_circle" : "error",
              }}
              size={18}
              tintColor={tint}
            />
          )}
        </View>
        <Text className="text-[15px] leading-5 text-[#6b625c]">
          {card.description}
        </Text>
      </View>
    </View>
  );
}

function StatusPill({ state }: { state: StageState }) {
  const label =
    state === "done" ? "Ready" : state === "error" ? "Needs attention" : "Running";
  const className =
    state === "done"
      ? "bg-[#ecfff4]"
      : state === "error"
        ? "bg-red-50"
        : "bg-[#fff0e8]";
  const textClassName =
    state === "done"
      ? "text-[#168a4a]"
      : state === "error"
        ? "text-red-700"
        : "text-[#ff4b0a]";

  return (
    <View className={`rounded-full px-3 py-1 ${className}`}>
      <Text family="accent" className={`text-[10px] font-semibold uppercase ${textClassName}`}>
        {label}
      </Text>
    </View>
  );
}
