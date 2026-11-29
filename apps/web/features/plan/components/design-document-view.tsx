'use client';

import { BlocksIcon, CodeIcon, EyeIcon, PaletteIcon } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useEffect, useRef } from 'react';
import Markdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';

import { ScrollArea } from '@repo/ui-web/components/scroll-area';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@repo/ui-web/components/tabs';
import { cn } from '@repo/ui-web/lib/utils';

import type { OnMount } from '@monaco-editor/react';
import type { RetrievedComponent } from '@repo/shared-types';

import {
  defineMonacoWarmTheme,
  MONACO_WARM_THEME,
} from '@/features/playground/components/monaco-warm-theme';
import { StatusPill } from '@/shared/components/layout/app-topbar';

const MonacoEditor = dynamic(async () => await import('@monaco-editor/react'), {
  ssr: false,
});

const shimmerLineClassName =
  'animate-shimmer block h-2.5 rounded-full bg-[linear-gradient(90deg,var(--color-cream-deep)_0%,var(--color-paper)_50%,var(--color-cream-deep)_100%)] bg-[length:200%_100%]';

const segmentTriggerClassName =
  'text-ink-soft hover:text-ink h-full rounded-full px-3 text-[13px] data-[state=active]:bg-paper data-[state=active]:text-ink data-[state=active]:shadow-soft focus-visible:shadow-glow focus-visible:ring-0';

const PRIORITY_ACCENTS = [
  'bg-coral-soft text-coral-deep',
  'bg-sky-soft text-sky-deep',
  'bg-sun-soft text-ink',
  'bg-sage-soft text-sage-deep',
  'bg-lilac-soft text-lilac-deep',
  'bg-blush-soft text-coral-deep',
];

/** Element renderers so the markdown preview is styled without a prose plugin. */
const markdownComponents: Components = {
  h1: ({ children }) => (
    <h1 className="font-display text-ink border-line-soft mt-6 mb-3 border-b pb-2 text-3xl leading-tight first:mt-0">
      {children}
    </h1>
  ),
  h2: ({ children }) => (
    <h2 className="font-display text-ink mt-6 mb-2 text-2xl leading-tight">{children}</h2>
  ),
  h3: ({ children }) => <h3 className="text-ink mt-4 mb-2 text-base font-semibold">{children}</h3>,
  p: ({ children }) => <p className="text-ink-soft my-2 text-sm leading-7">{children}</p>,
  ul: ({ children }) => (
    <ul className="text-ink-soft marker:text-coral my-2 list-disc pl-5 text-sm leading-7">
      {children}
    </ul>
  ),
  ol: ({ children }) => (
    <ol className="text-ink-soft marker:text-coral-deep my-2 list-decimal pl-5 text-sm leading-7">
      {children}
    </ol>
  ),
  li: ({ children }) => <li className="my-1 pl-1">{children}</li>,
  a: ({ children, href }) => (
    <a
      className="text-coral-deep decoration-coral/40 hover:decoration-coral underline underline-offset-2"
      href={href}
    >
      {children}
    </a>
  ),
  strong: ({ children }) => <strong className="text-ink font-semibold">{children}</strong>,
  blockquote: ({ children }) => (
    <blockquote className="border-coral bg-coral-soft/40 text-ink-soft my-3 rounded-r-[14px] border-l-[3px] py-1 pr-3 pl-4 text-sm italic">
      {children}
    </blockquote>
  ),
  code: ({ children, className }) => (
    <code
      className={cn(
        'bg-cream-deep text-ink rounded-md px-1.5 py-0.5 font-mono text-[0.85em]',
        className
      )}
    >
      {children}
    </code>
  ),
  pre: ({ children }) => (
    <pre className="border-line bg-cream my-3 overflow-x-auto rounded-[14px] border p-3 text-xs leading-6 [&_code]:bg-transparent [&_code]:p-0">
      {children}
    </pre>
  ),
  table: ({ children }) => (
    <div className="border-line my-3 overflow-x-auto rounded-[14px] border">
      <table className="w-full border-collapse text-sm">{children}</table>
    </div>
  ),
  th: ({ children }) => (
    <th className="border-line bg-cream-deep text-ink border-b px-3 py-2 text-left font-semibold">
      {children}
    </th>
  ),
  td: ({ children }) => (
    <td className="border-line-soft text-ink-soft border-b px-3 py-2">{children}</td>
  ),
  hr: () => <hr className="border-line my-4" />,
};

const ComponentInventory = ({ components }: { components: RetrievedComponent[] }) => {
  if (!components.length) {
    return null;
  }

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-ink flex items-center gap-2 text-sm font-semibold">
          <BlocksIcon className="text-sky-deep size-4" aria-hidden="true" />
          Components from the vector library
        </h3>
        <StatusPill label={`${components.length} ranked`} tone="sky" />
      </div>
      <ul className="grid gap-2 sm:grid-cols-2">
        {components.map((component, index) => (
          <li
            className="border-line-soft bg-cream/70 flex items-center justify-between gap-3 rounded-[16px] border px-3 py-2.5"
            key={`${component.componentType}-${component.priority}`}
          >
            <div className="flex min-w-0 items-center gap-3">
              <span
                className={cn(
                  'flex size-8 shrink-0 items-center justify-center rounded-[10px] text-xs font-semibold',
                  PRIORITY_ACCENTS[index % PRIORITY_ACCENTS.length]
                )}
              >
                {component.priority}
              </span>
              <div className="min-w-0">
                <p className="text-ink truncate text-sm font-medium">{component.componentType}</p>
                <p className="text-ink-faint truncate text-xs">
                  {component.source || component.title}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1 text-[11px] font-medium">
              <span className="bg-sage-soft text-sage-deep rounded-full px-2 py-0.5">
                {Math.round(component.similarity * 100)}% match
              </span>
              <span className="bg-sun-soft text-ink-soft rounded-full px-2 py-0.5">
                impact {component.impactWeight.toFixed(2)}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
};

/**
 * Renders the streamed `design.md`: a structured component inventory plus a
 * tabbed view of the document — a rendered markdown Preview and a live Monaco
 * Source that follows the stream as deltas arrive.
 */
export const DesignDocumentView = ({
  markdown,
  components,
  isStreaming,
}: {
  markdown: string;
  components: RetrievedComponent[];
  isStreaming: boolean;
}) => {
  const editorRef = useRef<Parameters<OnMount>[0] | null>(null);

  const handleMount: OnMount = (editor) => {
    editorRef.current = editor;
  };

  // Follow the stream: keep the latest line in view as the document grows.
  useEffect(() => {
    const editor = editorRef.current;

    if (!editor || !isStreaming) {
      return;
    }

    const model = editor.getModel();

    if (model) {
      editor.revealLine(model.getLineCount());
    }
  }, [markdown, isStreaming]);

  const hasContent = markdown.length > 0;

  return (
    <section className="border-line bg-paper shadow-soft rounded-[24px] border p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="bg-lilac-soft text-lilac-deep flex size-10 shrink-0 items-center justify-center rounded-[14px]">
            <PaletteIcon className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="font-display text-ink text-2xl leading-tight">Design plan</h2>
            <p className="text-ink-faint text-sm">
              Theming and component approach generated as{' '}
              <code className="bg-cream-deep text-ink-soft rounded-md px-1.5 py-0.5 font-mono text-xs">
                design.md
              </code>
              .
            </p>
          </div>
        </div>
        {isStreaming ? <StatusPill busy label="Streaming" tone="sky" /> : null}
      </div>

      <div className="mt-5 grid gap-5">
        <ComponentInventory components={components} />

        {hasContent ? (
          <Tabs className="w-full gap-3" defaultValue="preview">
            <TabsList className="bg-cream-deep h-9 rounded-full p-1 group-data-horizontal/tabs:h-9">
              <TabsTrigger className={segmentTriggerClassName} value="preview">
                <EyeIcon className="size-4" aria-hidden="true" />
                Preview
              </TabsTrigger>
              <TabsTrigger className={segmentTriggerClassName} value="source">
                <CodeIcon className="size-4" aria-hidden="true" />
                Source
              </TabsTrigger>
            </TabsList>
            <TabsContent value="preview">
              <ScrollArea className="border-line bg-cream/40 h-[32rem] rounded-[18px] border p-5">
                <Markdown components={markdownComponents} remarkPlugins={[remarkGfm]}>
                  {markdown}
                </Markdown>
              </ScrollArea>
            </TabsContent>
            <TabsContent value="source">
              <div className="border-line h-[32rem] overflow-hidden rounded-[18px] border">
                <MonacoEditor
                  beforeMount={defineMonacoWarmTheme}
                  height="100%"
                  language="markdown"
                  onMount={handleMount}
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
                  theme={MONACO_WARM_THEME}
                  value={markdown}
                />
              </div>
            </TabsContent>
          </Tabs>
        ) : (
          <div className="border-line rounded-[18px] border border-dashed p-5" role="status">
            <p className="text-ink-soft text-sm">
              {isStreaming
                ? 'Generating the theming and design approach...'
                : 'The design plan will appear here.'}
            </p>
            {isStreaming ? (
              <div className="mt-4 grid gap-2.5" aria-hidden="true">
                <span className={cn(shimmerLineClassName, 'w-11/12')} />
                <span className={cn(shimmerLineClassName, 'w-3/4')} />
                <span className={cn(shimmerLineClassName, 'w-5/6')} />
              </div>
            ) : null}
          </div>
        )}
      </div>
    </section>
  );
};
