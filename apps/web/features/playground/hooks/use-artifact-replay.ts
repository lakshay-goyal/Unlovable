'use client';

import { useEffect } from 'react';

import { parseLiveBoltXml } from '../utils/live-bolt-xml';
import { splitArtifactXmlIntoReplayChunks } from '../utils/replay-artifact-xml';

import type { CodeGeneration, GeneratedCodeAction, GeneratedCodeFile } from '@repo/shared-types';
import type { ChatMessage } from '@repo/shared-types/web/features/playground/components/code-playground';
import type { RefObject, Dispatch, SetStateAction } from 'react';
export function useArtifactReplay({
  applyGenerationXmlFiles,
  initialCodeGeneration,
  liveXmlRef,
  replayMode,
  setActions,
  setChatMessages,
  setLiveXml,
  setStatus,
}: {
  applyGenerationXmlFiles: (
    generatedFiles: GeneratedCodeFile[],
    activeFilePath?: string | null
  ) => void;
  initialCodeGeneration: CodeGeneration | null;
  liveXmlRef: RefObject<string>;
  replayMode: boolean;
  setActions: Dispatch<SetStateAction<GeneratedCodeAction[]>>;
  setChatMessages: Dispatch<SetStateAction<ChatMessage[]>>;
  setLiveXml: Dispatch<SetStateAction<string>>;
  setStatus: Dispatch<SetStateAction<string>>;
}) {
  const artifactXml = initialCodeGeneration?.artifactXml;

  useEffect(() => {
    if (!replayMode || !artifactXml) {
      return;
    }

    const chunks = splitArtifactXmlIntoReplayChunks(artifactXml);
    let chunkIndex = 0;
    liveXmlRef.current = '';
    setLiveXml('');
    setActions([]);
    applyGenerationXmlFiles([]);
    setStatus('running');
    setChatMessages([
      {
        id: 'assistant-replay',
        role: 'assistant',
        content:
          'Restoring your saved project. I’ll replay the generated files and spin up a fresh preview sandbox.',
        createdAt: new Date().toISOString(),
      },
    ]);

    const interval = window.setInterval(() => {
      if (chunkIndex >= chunks.length) {
        window.clearInterval(interval);
        setStatus('completed');
        return;
      }

      const nextXml = liveXmlRef.current + (chunks[chunkIndex] ?? '');
      chunkIndex += 1;
      liveXmlRef.current = nextXml;
      setLiveXml(nextXml);

      const parsed = parseLiveBoltXml(nextXml);
      setActions(parsed.actions);
      applyGenerationXmlFiles(parsed.files, parsed.activeFilePath);
    }, 180);

    return () => {
      window.clearInterval(interval);
    };
  }, [
    applyGenerationXmlFiles,
    artifactXml,
    liveXmlRef,
    replayMode,
    setActions,
    setChatMessages,
    setLiveXml,
    setStatus,
  ]);
}
