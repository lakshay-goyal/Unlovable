import { useLocalSearchParams, useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';

import {
  isGenerationInProgress,
  isPreviewPreparationFinished,
  isGenerationFinished,
} from '@repo/generation-display-formatters';
import { Screen, Text } from '@repo/ui-mobile';
import { MOBILE_GENERATION_POLL_INTERVAL_MS as POLL_INTERVAL_MS } from '@repo/utils/constants/clients/mobile';

import { GeneratedFilesList } from './components/generated-files-list';
import { useCodegenProgressEvents } from './hooks/use-codegen-progress-events';
import { resolveActiveStep } from './utils/resolve-active-step';

import type { CodeGeneration, CodeGenerationSandboxStatus } from '@repo/backend-api-client';
import type { CodegenFileProgress } from '@repo/shared-types/generation-display-formatters/index';
import type { StageCard } from '@repo/shared-types/mobile/shared/progress/progress-card';

import { mobileApiClient } from '@/shared/api/mobile-api';
import { getParam } from '@/shared/navigation/params';
import { routes } from '@/shared/navigation/routes';
import { readStoredStream } from '@/shared/storage/stream-storage';
import { parseCodeGenerationStreamMessage } from '@/shared/stream/parse-stream-message';
import { AppHeader } from '@/shared/ui/app-header';
import { BuildProcessStepper, BuildTipBanner } from '@/shared/ui/build-process-stepper';

export default function ProjectStatusScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    id?: string | string[];
    jobId?: string | string[];
  }>();
  const codeGenerationId = getParam(params.id);
  const routeJobId = getParam(params.jobId);
  const [codeGeneration, setCodeGeneration] = useState<CodeGeneration | null>(null);
  const [codegenStatus, setCodegenStatus] = useState<string>('saved');
  const [sandboxStatus, setSandboxStatus] = useState<CodeGenerationSandboxStatus | null>(null);
  const [sandboxPreviewUrl, setSandboxPreviewUrl] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [needsPolling, setNeedsPolling] = useState(false);
  const [cards, setCards] = useState<StageCard[]>([
    {
      id: 'build-start',
      title: 'Project generation started',
      description: 'Waiting for implementation worker status.',
      state: 'running',
      icon: {
        ios: 'hammer.fill',
        android: 'construction',
        web: 'construction',
      },
    },
  ]);
  const [fileProgress, setFileProgress] = useState<CodegenFileProgress>({
    completedFilePaths: [],
    activeFilePath: null,
  });
  const previewOpenedRef = useRef(false);
  const codegenSocketRef = useRef<WebSocket | null>(null);
  const xmlBufferRef = useRef('');
  const lastChunkIndexRef = useRef(-1);
  const effectiveCodegenJobId = routeJobId ?? codeGeneration?.jobId ?? null;

  const activeStepIndex = useMemo(
    () => resolveActiveStep(codegenStatus, sandboxStatus, cards),
    [cards, codegenStatus, sandboxStatus]
  );

  const isComplete = sandboxStatus === 'ready' || codegenStatus === 'completed';

  const addCard = useCallback((card: StageCard) => {
    setCards((currentCards) => {
      const existingIndex = currentCards.findIndex((currentCard) => currentCard.id === card.id);

      if (existingIndex === -1) {
        return [...currentCards, card].slice(-12);
      }

      const nextCards = [...currentCards];
      nextCards[existingIndex] = card;
      return nextCards;
    });
  }, []);

  const hydrateCodeGeneration = useCallback((nextCodeGeneration: CodeGeneration | null) => {
    if (!nextCodeGeneration) {
      return;
    }

    setCodeGeneration(nextCodeGeneration);
    setCodegenStatus(nextCodeGeneration.status);
    setSandboxStatus(nextCodeGeneration.sandboxStatus ?? null);
    setSandboxPreviewUrl(nextCodeGeneration.sandboxPreviewUrl ?? null);
    setErrorMessage(
      nextCodeGeneration.errorMessage ?? nextCodeGeneration.sandboxErrorMessage ?? null
    );
  }, []);

  const refreshCodeGeneration = useCallback(async () => {
    if (!codeGenerationId) {
      return null;
    }

    const response = await mobileApiClient.getCodeGenerationById(codeGenerationId);
    const nextCodeGeneration = response.data.codeGeneration;
    hydrateCodeGeneration(nextCodeGeneration);
    return nextCodeGeneration;
  }, [codeGenerationId, hydrateCodeGeneration]);

  useEffect(() => {
    let mounted = true;

    async function load() {
      if (!codeGenerationId) {
        setErrorMessage('Missing project generation id.');
        setIsLoading(false);
        return;
      }

      try {
        const nextCodeGeneration = await refreshCodeGeneration();

        if (!mounted) {
          return;
        }

        if (!nextCodeGeneration) {
          setErrorMessage('Project generation not found.');
        }
      } catch (error) {
        if (mounted) {
          setErrorMessage(
            error instanceof Error ? error.message : 'Unable to load project status.'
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

  const handleCodegenEvent = useCodegenProgressEvents({
    addCard,
    codegenSocketRef,
    lastChunkIndexRef,
    refreshCodeGeneration,
    setCodegenStatus,
    setErrorMessage,
    setFileProgress,
    setSandboxPreviewUrl,
    setSandboxStatus,
    xmlBufferRef,
  });

  // Reconnect only when the job changes or the run finishes; status changes inside a live
  // run (queued -> running) must not tear down the socket and drop events.
  const codegenIsTerminal = isGenerationFinished(codegenStatus);

  useEffect(() => {
    if (!effectiveCodegenJobId || !codeGeneration?.id || codegenIsTerminal) {
      return;
    }

    let disposed = false;
    const codegenJobId = effectiveCodegenJobId;

    async function connectCodegenStream() {
      const storedStream = await readStoredStream('codegen', codegenJobId);

      if (disposed) {
        return;
      }

      if (!storedStream?.url) {
        setNeedsPolling(true);
        return;
      }

      setNeedsPolling(false);
      const socket = new WebSocket(storedStream.url);
      codegenSocketRef.current = socket;

      socket.onmessage = (message) => {
        const event = parseCodeGenerationStreamMessage(message.data);

        if (!event) {
          if (__DEV__) {
            console.warn('[codegen-stream] ignored an invalid build stream message');
          }
          return;
        }

        try {
          handleCodegenEvent(event);
        } catch {
          setErrorMessage('Unable to read build stream event.');
        }
      };

      socket.onerror = () => {
        setNeedsPolling(true);
      };
    }

    void connectCodegenStream();

    return () => {
      disposed = true;
      codegenSocketRef.current?.close();
      codegenSocketRef.current = null;
    };
  }, [addCard, codeGeneration?.id, codegenIsTerminal, effectiveCodegenJobId, handleCodegenEvent]);

  useEffect(() => {
    const shouldPoll =
      needsPolling ||
      Boolean(
        codeGeneration?.id &&
        !sandboxPreviewUrl &&
        (isGenerationInProgress(codegenStatus) ||
          !isPreviewPreparationFinished(sandboxStatus) ||
          (sandboxStatus === 'failed' && !isGenerationFinished(codegenStatus)))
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
      sandboxStatus !== 'ready' ||
      previewOpenedRef.current
    ) {
      return;
    }

    previewOpenedRef.current = true;
    router.replace(routes.preview(codeGeneration.id));
  }, [codeGeneration?.id, router, sandboxPreviewUrl, sandboxStatus]);

  if (isLoading) {
    return (
      <Screen className="bg-white" contentClassName="items-center justify-center px-6">
        <ActivityIndicator color="#ff4b0a" />
        <Text className="mt-3 font-medium text-[#6b625c]">Loading project status</Text>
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

      <ScrollView contentContainerClassName="gap-6 pb-8 pt-4" showsVerticalScrollIndicator={false}>
        <View className="gap-1.5">
          <Text className="text-[26px] font-bold text-[#15130f]">
            {isComplete ? 'Your app is ready!' : 'Building your app...'}
          </Text>
          <Text className="text-[15px] leading-[22px] text-[#6b625c]">
            {isComplete ? 'Opening your preview now.' : 'Our AI is working its magic ✨'}
          </Text>
        </View>

        <BuildProcessStepper activeStepIndex={activeStepIndex} allComplete={isComplete} />

        {fileProgress.completedFilePaths.length > 0 || fileProgress.activeFilePath ? (
          <GeneratedFilesList fileProgress={fileProgress} />
        ) : null}

        {!isComplete ? <BuildTipBanner /> : null}

        {errorMessage ? (
          <View className="rounded-[16px] border border-red-200 bg-red-50 px-4 py-3">
            <Text className="text-sm font-semibold text-red-700" accessibilityLiveRegion="polite">
              {errorMessage}
            </Text>
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
