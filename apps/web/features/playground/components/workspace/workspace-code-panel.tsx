'use client';
import { LockIcon } from 'lucide-react';

import { TabsContent } from '@repo/ui-web/components/primitives/tabs';

import { FileTypeIcon } from '../file-type-icon';
import { FolderExplorer } from '../folder-explorer';
import { defineMonacoWarmTheme, MONACO_WARM_THEME } from '../monaco-warm-theme';

import { MonacoEditor } from './monaco-editor';

import type { OnMount } from '@monaco-editor/react';
import type { GeneratedCodeFile } from '@repo/shared-types';

import { EditorSkeleton } from '@/shared/components/loading-skeletons';
export function WorkspaceCodePanel({
  editorPath,
  files,
  handleEditorMount,
  handleFileSelect,
  selectedFile,
  status,
}: {
  editorPath: string;
  files: GeneratedCodeFile[];
  handleEditorMount: OnMount;
  handleFileSelect: (file: GeneratedCodeFile) => void;
  selectedFile: GeneratedCodeFile | null;
  status: string;
}) {
  return (
    <TabsContent className="min-h-0 flex-1" value="code">
      <div className="flex h-full min-h-0 flex-col md:flex-row">
        <aside
          aria-label="Project files"
          className="border-line-soft bg-cream/60 flex max-h-40 shrink-0 flex-col border-b md:max-h-none md:w-[240px] md:border-r md:border-b-0"
        >
          <div className="text-ink-faint flex h-9 shrink-0 items-center justify-between px-4 text-[11px] font-semibold tracking-[0.08em] uppercase">
            <span>Files</span>
            <span className="border-line bg-paper rounded-full border px-1.5 font-mono text-[10px] tracking-normal">
              {files.length}
            </span>
          </div>
          <div className="min-h-0 flex-1">
            <FolderExplorer
              files={files}
              onFileSelect={handleFileSelect}
              selectedFile={selectedFile?.path}
            />
          </div>
        </aside>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="border-line-soft bg-cream/40 flex h-10 shrink-0 items-end gap-2 border-b px-2">
            <div className="border-line border-b-paper bg-paper text-ink -mb-px flex h-8 min-w-0 items-center gap-2 rounded-t-[12px] border px-3 font-mono text-xs">
              <FileTypeIcon path={selectedFile?.path} />
              <span className="truncate">{editorPath}</span>
            </div>
            <span className="text-ink-faint mb-2 ml-auto hidden shrink-0 items-center gap-1.5 text-[11px] sm:flex">
              {status === 'running' ? (
                <>
                  <span className="bg-coral size-1.5 animate-pulse rounded-full" />
                  Streaming
                </>
              ) : (
                <>
                  <LockIcon className="size-3" aria-hidden="true" />
                  Read-only
                </>
              )}
            </span>
          </div>
          <div className="min-h-0 flex-1">
            {selectedFile ? (
              <MonacoEditor
                beforeMount={defineMonacoWarmTheme}
                height="100%"
                language={selectedFile.language ?? 'plaintext'}
                loading={<EditorSkeleton />}
                onMount={handleEditorMount}
                options={{
                  minimap: { enabled: false },
                  readOnly: true,
                  scrollBeyondLastLine: false,
                  fontSize: 13,
                  lineHeight: 21,
                  wordWrap: 'on',
                  automaticLayout: true,
                  padding: { top: 12, bottom: 12 },
                  overviewRulerBorder: false,
                }}
                path={selectedFile.path}
                theme={MONACO_WARM_THEME}
                value={selectedFile.content}
              />
            ) : (
              <div className="text-ink-faint flex h-full items-center justify-center p-6 text-center text-sm">
                Files will appear as XML chunks stream in.
              </div>
            )}
          </div>
        </div>
      </div>
    </TabsContent>
  );
}
