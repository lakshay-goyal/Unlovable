import { useLocalSearchParams, useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';

import {
  isGenerationInProgress,
  isPreviewPreparationFinished,
  isGenerationFinished,
  parseGeneratedFileProgressFromXml,
} from '@repo/generation-display-formatters';
import { Screen, Text } from '@repo/ui-mobile';
import { MOBILE_GENERATION_POLL_INTERVAL_MS as POLL_INTERVAL_MS } from '@repo/utils/constants/mobile';

import type {
  CodeGeneration,
  CodeGenerationSandboxStatus,
  CodeGenerationStreamEvent,
} from '@repo/backend-api-client';
import type { CodegenFileProgress } from '@repo/shared-types/generation-display-formatters/index';
import type { StageCard } from '@repo/shared-types/mobile/shared/progress/progress-card';
import type { BuildStepIndex } from '@repo/shared-types/mobile/shared/ui/build-process-stepper';

import { mobileApiClient } from '@/shared/api/mobile-api';
import { getParam } from '@/shared/navigation/params';
import { routes } from '@/shared/navigation/routes';
import { readStoredStream, removeStoredStream } from '@/shared/storage/stream-storage';
import { parseCodeGenerationStreamMessage } from '@/shared/stream/parse-stream-message';
import { AppHeader } from '@/shared/ui/app-header';
import { BuildProcessStepper, BuildTipBanner } from '@/shared/ui/build-process-stepper';

function resolveActiveStep(
  codegenStatus: string,
  sandboxStatus: CodeGenerationSandboxStatus | null,
  cards: StageCard[]
): BuildStepIndex {
  if (sandboxStatus === 'ready' || codegenStatus === 'completed') {
    return 5;
  }

  if (
    sandboxStatus === 'building' ||
    sandboxStatus === 'starting' ||
    sandboxStatus === 'installing'
  ) {
    return 5;
  }

  if (sandboxStatus === 'creating' || sandboxStatus === 'syncing') {
    return 4;
  }

  const hasImplementation = cards.some(
    (card) => card.id === 'implementation' || card.id.startsWith('stage-') || card.id === 'xml'
  );
  if (hasImplementation) {
    return 3;
  }

  const hasArtifact = cards.some((card) => card.id === 'artifact');
  if (hasArtifact) {
    return 2;
  }

  const hasClaimed = cards.some((card) => card.id === 'build-claimed');
  if (hasClaimed) {
    return 1;
  }

  return 0;
}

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

  const handleCodegenEvent = useCallback(
    (event: CodeGenerationStreamEvent) => {
      if (event.type === 'heartbeat') {
        return;
      }

      if (event.type === 'queued') {
        setCodegenStatus('queued');
        addCard({
          id: 'build-queued',
          title: 'Build queued',
          description: event.message ?? 'Waiting for an implementation worker.',
          state: 'running',
          icon: {
            ios: 'tray.full.fill',
            android: 'inventory_2',
            web: 'inventory_2',
          },
        });
        return;
      }

      if (event.type === 'claimed') {
        setCodegenStatus('running');
        addCard({
          id: 'build-claimed',
          title: 'Builder assigned',
          description: event.message,
          state: 'running',
          icon: {
            ios: 'person.crop.circle.badge.checkmark',
            android: 'person_check',
            web: 'person_check',
          },
        });
        return;
      }

      if (event.type === 'artifact_metadata') {
        setCodegenStatus('running');
        addCard({
          id: 'artifact',
          title: event.title,
          description: 'Project implementation has started.',
          state: 'running',
          icon: {
            ios: 'wand.and.stars',
            android: 'auto_fix_high',
            web: 'auto_fix_high',
          },
        });
        return;
      }

      if (event.type === 'xml_chunk') {
        setCodegenStatus('running');

        // The orchestrator replays buffered chunks on connect; skip any chunk
        // we already appended so the XML buffer never doubles up.
        if (event.chunkIndex <= lastChunkIndexRef.current) {
          return;
        }

        lastChunkIndexRef.current = event.chunkIndex;
        xmlBufferRef.current += event.delta;

        const progress = parseGeneratedFileProgressFromXml(xmlBufferRef.current);
        setFileProgress(progress);

        const completedCount = progress.completedFilePaths.length;
        addCard({
          id: 'implementation',
          title: 'Generating implementation',
          description: progress.activeFilePath
            ? `Writing ${progress.activeFilePath}`
            : `${completedCount} file${completedCount === 1 ? '' : 's'} generated.`,
          state: 'running',
          icon: {
            ios: 'shippingbox.fill',
            android: 'deployed_code',
            web: 'deployed_code',
          },
        });
        return;
      }

      if (event.type === 'stage_log') {
        if (event.level === 'error') {
          setErrorMessage('A backend build stage reported an error.');
        }
        addCard({
          id: `stage-${event.stage}`,
          title: event.stage,
          description: event.message,
          state: event.level === 'error' ? 'error' : 'running',
          icon: { ios: 'terminal.fill', android: 'terminal', web: 'terminal' },
        });
        return;
      }

      if (event.type === 'sandbox_status') {
        setSandboxStatus(event.status);
        if (event.previewUrl) {
          setSandboxPreviewUrl(event.previewUrl);
        }
        if (event.status === 'failed') {
          setErrorMessage(event.message);
        } else {
          setErrorMessage(null);
        }
        addCard({
          id: `sandbox-${event.status}`,
          title: event.status,
          description: event.message,
          state: event.status === 'failed' ? 'error' : 'running',
          icon: {
            ios: 'iphone.gen3.radiowaves.left.and.right',
            android: 'deployed_code',
            web: 'deployed_code',
          },
        });
        return;
      }

      if (event.type === 'sandbox_ready') {
        setSandboxStatus('ready');
        setSandboxPreviewUrl(event.previewUrl);
        setErrorMessage(null);
        addCard({
          id: 'sandbox-ready',
          title: 'Preview ready',
          description: 'Opening the generated app inside mobile preview.',
          state: 'done',
          icon: {
            ios: 'rectangle.on.rectangle',
            android: 'web_asset',
            web: 'web_asset',
          },
        });
        return;
      }

      if (event.type === 'sandbox_error') {
        setSandboxStatus('failed');
        setErrorMessage(event.message);
        addCard({
          id: 'sandbox-error',
          title: 'Preview reported an error',
          description: 'Waiting for the backend worker to repair the generated app.',
          state: 'error',
          icon: { ios: 'xmark.octagon.fill', android: 'error', web: 'error' },
        });
        return;
      }

      if (event.type === 'completed') {
        setCodegenStatus('completed');
        setFileProgress((progress) => ({
          completedFilePaths:
            progress.activeFilePath &&
            !progress.completedFilePaths.includes(progress.activeFilePath)
              ? [...progress.completedFilePaths, progress.activeFilePath]
              : progress.completedFilePaths,
          activeFilePath: null,
        }));
        addCard({
          id: 'build-completed',
          title: 'Implementation complete',
          description: 'Generated files were saved and preview setup has finished.',
          state: 'done',
          icon: {
            ios: 'checkmark.seal.fill',
            android: 'task_alt',
            web: 'task_alt',
          },
        });
        void removeStoredStream('codegen', event.jobId);
        void refreshCodeGeneration();
        return;
      }

      if (event.type === 'error') {
        setCodegenStatus('failed');
        setErrorMessage(event.message);
        addCard({
          id: 'build-error',
          title: 'Build failed',
          description: event.message,
          state: 'error',
          icon: { ios: 'xmark.octagon.fill', android: 'error', web: 'error' },
        });
        void removeStoredStream('codegen', event.jobId);
        codegenSocketRef.current?.close();
      }
    },
    [addCard, refreshCodeGeneration]
  );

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

function GeneratedFilesList({ fileProgress }: { fileProgress: CodegenFileProgress }) {
  return (
    <View className="gap-3 rounded-[22px] border border-[#ead7ca] bg-white/90 p-4 shadow-sm">
      <Text className="text-[17px] font-bold text-[#15130f]">Generated files</Text>
      <View className="gap-2">
        {fileProgress.completedFilePaths.map((filePath) => (
          <View key={filePath} className="flex-row items-center gap-2.5">
            <SymbolView
              name={{
                ios: 'checkmark.circle.fill',
                android: 'check_circle',
                web: 'check_circle',
              }}
              size={16}
              tintColor="#168a4a"
            />
            <Text className="flex-1 text-[14px] leading-5 text-[#6b625c]" numberOfLines={1}>
              {filePath}
            </Text>
          </View>
        ))}
        {fileProgress.activeFilePath ? (
          <View className="flex-row items-center gap-2.5">
            <ActivityIndicator color="#ff4b0a" size="small" />
            <Text
              className="flex-1 text-[14px] leading-5 font-semibold text-[#15130f]"
              numberOfLines={1}
            >
              {fileProgress.activeFilePath}
            </Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}
