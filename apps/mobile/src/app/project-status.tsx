import type {
  CodeGeneration,
  CodeGenerationSandboxStatus,
  CodeGenerationStreamEvent,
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
import { routes } from "@/shared/navigation/routes";
import {
  readStoredStream,
  removeStoredStream,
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

function getSandboxStatusLabel(status?: CodeGenerationSandboxStatus | null) {
  switch (status) {
    case "unsupported":
      return "Preview unavailable";
    case "creating":
      return "Creating sandbox";
    case "syncing":
      return "Syncing project";
    case "installing":
      return "Installing";
    case "building":
      return "Building preview";
    case "starting":
      return "Starting preview";
    case "ready":
      return "Preview ready";
    case "stopped":
      return "Preview stopped";
    case "failed":
      return "Preview failed";
    default:
      return "Project generation";
  }
}

function isActiveStatus(status?: string | null) {
  return status === "queued" || status === "assigned" || status === "running";
}

function isTerminalStatus(status?: string | null) {
  return status === "completed" || status === "failed";
}

function isPreviewTerminal(status?: CodeGenerationSandboxStatus | null) {
  return (
    status === "ready" ||
    status === "failed" ||
    status === "unsupported" ||
    status === "stopped"
  );
}

export default function ProjectStatusScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    id?: string | string[];
    jobId?: string | string[];
  }>();
  const codeGenerationId = getParam(params.id);
  const routeJobId = getParam(params.jobId);
  const [codeGeneration, setCodeGeneration] = useState<CodeGeneration | null>(
    null,
  );
  const [codegenStatus, setCodegenStatus] = useState<string>("saved");
  const [sandboxStatus, setSandboxStatus] =
    useState<CodeGenerationSandboxStatus | null>(null);
  const [sandboxPreviewUrl, setSandboxPreviewUrl] = useState<string | null>(
    null,
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [needsPolling, setNeedsPolling] = useState(false);
  const [cards, setCards] = useState<StageCard[]>([
    {
      id: "build-start",
      title: "Project generation started",
      description: "Waiting for implementation worker status.",
      state: "running",
      icon: { ios: "hammer.fill", android: "construction", web: "construction" },
    },
  ]);
  const previewOpenedRef = useRef(false);
  const codegenSocketRef = useRef<WebSocket | null>(null);
  const effectiveCodegenJobId = routeJobId ?? codeGeneration?.jobId ?? null;

  const headline = useMemo(() => {
    if (sandboxStatus === "ready") {
      return "Opening preview";
    }

    if (sandboxStatus === "failed" && !isTerminalStatus(codegenStatus)) {
      return "Repairing preview";
    }

    return getSandboxStatusLabel(sandboxStatus);
  }, [codegenStatus, sandboxStatus]);

  const addCard = useCallback((card: StageCard) => {
    setCards((currentCards) => {
      const existingIndex = currentCards.findIndex(
        (currentCard) => currentCard.id === card.id,
      );

      if (existingIndex === -1) {
        return [...currentCards, card].slice(-12);
      }

      const nextCards = [...currentCards];
      nextCards[existingIndex] = card;
      return nextCards;
    });
  }, []);

  const hydrateCodeGeneration = useCallback(
    (nextCodeGeneration: CodeGeneration | null) => {
      if (!nextCodeGeneration) {
        return;
      }

      setCodeGeneration(nextCodeGeneration);
      setCodegenStatus(nextCodeGeneration.status);
      setSandboxStatus(nextCodeGeneration.sandboxStatus ?? null);
      setSandboxPreviewUrl(nextCodeGeneration.sandboxPreviewUrl ?? null);
      setErrorMessage(
        nextCodeGeneration.errorMessage ??
          nextCodeGeneration.sandboxErrorMessage ??
          null,
      );
    },
    [],
  );

  const refreshCodeGeneration = useCallback(async () => {
    if (!codeGenerationId) {
      return null;
    }

    const response = await mobileApiClient.getCodeGenerationById(
      codeGenerationId,
    );
    const nextCodeGeneration = response.data.codeGeneration;
    hydrateCodeGeneration(nextCodeGeneration);
    return nextCodeGeneration;
  }, [codeGenerationId, hydrateCodeGeneration]);

  useEffect(() => {
    let mounted = true;

    async function load() {
      if (!codeGenerationId) {
        setErrorMessage("Missing project generation id.");
        setIsLoading(false);
        return;
      }

      try {
        const nextCodeGeneration = await refreshCodeGeneration();

        if (!mounted) {
          return;
        }

        if (!nextCodeGeneration) {
          setErrorMessage("Project generation not found.");
        }
      } catch (error) {
        if (mounted) {
          setErrorMessage(
            error instanceof Error
              ? error.message
              : "Unable to load project status.",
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
  }, [codeGenerationId, refreshCodeGeneration]);

  const handleCodegenEvent = useCallback(
    (event: CodeGenerationStreamEvent) => {
      if (event.type === "heartbeat") {
        return;
      }

      if (event.type === "queued") {
        setCodegenStatus("queued");
        addCard({
          id: "build-queued",
          title: "Build queued",
          description: event.message ?? "Waiting for an implementation worker.",
          state: "running",
          icon: { ios: "tray.full.fill", android: "inventory_2", web: "inventory_2" },
        });
        return;
      }

      if (event.type === "claimed") {
        setCodegenStatus("running");
        addCard({
          id: "build-claimed",
          title: "Builder assigned",
          description: event.message,
          state: "running",
          icon: { ios: "person.crop.circle.badge.checkmark", android: "person_check", web: "person_check" },
        });
        return;
      }

      if (event.type === "artifact_metadata") {
        setCodegenStatus("running");
        addCard({
          id: "artifact",
          title: event.title,
          description: "Project implementation has started.",
          state: "running",
          icon: { ios: "wand.and.stars", android: "auto_fix_high", web: "auto_fix_high" },
        });
        return;
      }

      if (event.type === "xml_chunk") {
        setCodegenStatus("running");
        addCard({
          id: "implementation",
          title: "Generating implementation",
          description: `${event.chunkIndex + 1} build chunks processed.`,
          state: "running",
          icon: { ios: "shippingbox.fill", android: "deployed_code", web: "deployed_code" },
        });
        return;
      }

      if (event.type === "stage_log") {
        if (event.level === "error") {
          setErrorMessage("A backend build stage reported an error.");
        }
        addCard({
          id: `stage-${event.stage}`,
          title: stageToTitle(event.stage),
          description: getStageDescription(event.stage, event.level),
          state: event.level === "error" ? "error" : "running",
          icon: { ios: "terminal.fill", android: "terminal", web: "terminal" },
        });
        return;
      }

      if (event.type === "sandbox_status") {
        setSandboxStatus(event.status);
        if (event.previewUrl) {
          setSandboxPreviewUrl(event.previewUrl);
        }
        if (event.status === "failed") {
          setErrorMessage(event.message);
        } else {
          setErrorMessage(null);
        }
        addCard({
          id: `sandbox-${event.status}`,
          title: getSandboxStatusLabel(event.status),
          description: event.message,
          state: event.status === "failed" ? "error" : "running",
          icon: { ios: "iphone.gen3.radiowaves.left.and.right", android: "deployed_code", web: "deployed_code" },
        });
        return;
      }

      if (event.type === "sandbox_ready") {
        setSandboxStatus("ready");
        setSandboxPreviewUrl(event.previewUrl);
        setErrorMessage(null);
        addCard({
          id: "sandbox-ready",
          title: "Preview ready",
          description: "Opening the generated app inside mobile preview.",
          state: "done",
          icon: { ios: "rectangle.on.rectangle", android: "web_asset", web: "web_asset" },
        });
        return;
      }

      if (event.type === "sandbox_error") {
        setSandboxStatus("failed");
        setErrorMessage(event.message);
        addCard({
          id: "sandbox-error",
          title: "Preview reported an error",
          description: "Waiting for the backend worker to repair the generated app.",
          state: "error",
          icon: { ios: "xmark.octagon.fill", android: "error", web: "error" },
        });
        return;
      }

      if (event.type === "completed") {
        setCodegenStatus("completed");
        addCard({
          id: "build-completed",
          title: "Implementation complete",
          description: "Generated files were saved and preview setup has finished.",
          state: "done",
          icon: { ios: "checkmark.seal.fill", android: "task_alt", web: "task_alt" },
        });
        void removeStoredStream("codegen", event.jobId);
        void refreshCodeGeneration();
        return;
      }

      if (event.type === "error") {
        setCodegenStatus("failed");
        setErrorMessage(event.message);
        addCard({
          id: "build-error",
          title: "Build failed",
          description: event.message,
          state: "error",
          icon: { ios: "xmark.octagon.fill", android: "error", web: "error" },
        });
        void removeStoredStream("codegen", event.jobId);
        codegenSocketRef.current?.close();
      }
    },
    [addCard, refreshCodeGeneration],
  );

  useEffect(() => {
    if (
      !effectiveCodegenJobId ||
      !codeGeneration?.id ||
      isTerminalStatus(codegenStatus)
    ) {
      return;
    }

    let disposed = false;
    const codegenJobId = effectiveCodegenJobId;

    async function connectCodegenStream() {
      const storedStream = await readStoredStream("codegen", codegenJobId);

      if (disposed) {
        return;
      }

      if (!storedStream?.url) {
        setNeedsPolling(true);
        addCard({
          id: "restore-build",
          title: "Restoring build progress",
          description: "Live build stream is unavailable, so mobile is reading saved backend status.",
          state: "running",
          icon: { ios: "arrow.triangle.2.circlepath", android: "sync", web: "sync" },
        });
        return;
      }

      setNeedsPolling(false);
      const socket = new WebSocket(storedStream.url);
      codegenSocketRef.current = socket;

      socket.onopen = () => {
        addCard({
          id: "build-stream",
          title: "Build stream connected",
          description: "Watching implementation and E2B preview progress.",
          state: "running",
          icon: { ios: "dot.radiowaves.left.and.right", android: "wifi", web: "wifi" },
        });
      };

      socket.onmessage = (message) => {
        try {
          const event = JSON.parse(message.data as string) as CodeGenerationStreamEvent;
          handleCodegenEvent(event);
        } catch {
          setErrorMessage("Unable to read build stream event.");
        }
      };

      socket.onerror = () => {
        setNeedsPolling(true);
        addCard({
          id: "build-stream-error",
          title: "Build stream interrupted",
          description: "Continuing from saved backend progress.",
          state: "running",
          icon: { ios: "exclamationmark.arrow.triangle.2.circlepath", android: "sync_problem", web: "sync_problem" },
        });
      };
    }

    void connectCodegenStream();

    return () => {
      disposed = true;
      codegenSocketRef.current?.close();
      codegenSocketRef.current = null;
    };
  }, [
    addCard,
    codeGeneration?.id,
    codegenStatus,
    effectiveCodegenJobId,
    handleCodegenEvent,
  ]);

  useEffect(() => {
    const shouldPoll =
      needsPolling ||
      Boolean(
        codeGeneration?.id &&
          !sandboxPreviewUrl &&
          (isActiveStatus(codegenStatus) ||
            !isPreviewTerminal(sandboxStatus) ||
            (sandboxStatus === "failed" && !isTerminalStatus(codegenStatus))),
      );

    if (!shouldPoll || !codeGeneration?.id) {
      return;
    }

    const interval = setInterval(() => {
      void refreshCodeGeneration().catch(() => null);
    }, POLL_INTERVAL_MS);

    return () => clearInterval(interval);
  }, [
    codeGeneration?.id,
    codegenStatus,
    needsPolling,
    refreshCodeGeneration,
    sandboxPreviewUrl,
    sandboxStatus,
  ]);

  useEffect(() => {
    if (
      !codeGeneration?.id ||
      !sandboxPreviewUrl ||
      sandboxStatus !== "ready" ||
      previewOpenedRef.current
    ) {
      return;
    }

    previewOpenedRef.current = true;
    router.replace(routes.preview(codeGeneration.id));
  }, [codeGeneration?.id, router, sandboxPreviewUrl, sandboxStatus]);

  if (isLoading) {
    return (
      <BrandBackground intensity="soft">
        <Screen className="bg-transparent" contentClassName="items-center justify-center px-6">
          <ActivityIndicator color="#ff4b0a" />
          <Text className="mt-3 font-medium text-[#6b625c]">Loading project status</Text>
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
            <Text family="accent" variant="accent">Project status</Text>
            <Text className="text-[34px] font-bold leading-[39px] text-[#15130f]">
              {headline}
            </Text>
            <Text className="text-[16px] leading-6 text-[#6b625c]">
              Mobile shows implementation and preview status only. Generated source code stays on the backend.
            </Text>
          </View>

          <GlassSurface className="gap-3" tone="light">
            <View className="flex-row items-start justify-between gap-3">
              <View className="flex-1 gap-1">
                <Text className="text-[17px] font-bold text-[#15130f]">
                  Code generation
                </Text>
                <Text className="text-sm font-medium text-[#6b625c]">
                  {codegenStatus} · {getSandboxStatusLabel(sandboxStatus)}
                </Text>
              </View>
              <StatusPill
                state={
                  errorMessage
                    ? "error"
                    : sandboxStatus === "ready"
                      ? "done"
                      : "running"
                }
              />
            </View>
          </GlassSurface>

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

          {sandboxPreviewUrl && codeGeneration?.id ? (
            <Button
              onPress={() => router.replace(routes.preview(codeGeneration.id))}
              rightIcon={
                <SymbolView
                  name={{ ios: "arrow.right", android: "arrow_forward", web: "arrow_forward" }}
                  size={17}
                  tintColor="#ffffff"
                />
              }
              size="lg"
              variant="brand"
            >
              Open preview
            </Button>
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

function stageToTitle(stage: string) {
  return stage
    .split(".")
    .filter(Boolean)
    .map((part) => part.slice(0, 1).toUpperCase() + part.slice(1))
    .join(" ");
}

function getStageDescription(stage: string, level: "debug" | "info" | "warn" | "error") {
  if (level === "error") {
    return "The backend reported a build-stage error.";
  }

  if (stage.includes("sandbox")) {
    return "Preparing the generated app preview environment.";
  }

  if (stage.includes("xml") || stage.includes("artifact")) {
    return "Processing generated project output without showing source code.";
  }

  return "Advancing the backend execution pipeline.";
}
