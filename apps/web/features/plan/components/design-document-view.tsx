'use client';

import { BlocksIcon, BookOpenIcon, CodeIcon, PaletteIcon } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useEffect, useRef } from 'react';
import Markdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@repo/ui-web/components/primitives/tabs';
import { cn } from '@repo/ui-web/lib/utils';
import { PLAN_PRIORITY_ACCENTS as PRIORITY_ACCENTS } from '@repo/utils/constants/clients/web';

import { getHeadingText, slugifyHeading } from '../utils/plan-outline';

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

/** Element renderers so the markdown preview is styled without a prose plugin. */
const markdownComponents: Components = {
  h1: ({ children }) => (
    <h1 className="font-display text-ink border-line-soft mt-6 mb-3 border-b pb-2 text-3xl leading-tight first:mt-0">
      {children}
    </h1>
  ),
  h2: ({ children }) => (
    <h2
      className="font-display text-ink border-line-soft mt-8 mb-3 scroll-mt-24 border-t pt-6 text-2xl leading-tight first:mt-0 first:border-t-0 first:pt-0"
      id={slugifyHeading(getHeadingText(children))}
    >
      {children}
    </h2>
  ),
  h3: ({ children }) => <h3 className="text-ink mt-4 mb-2 text-base font-semibold">{children}</h3>,
  p: ({ children }) => <p className="text-ink-soft my-2 text-[15px] leading-7">{children}</p>,
  ul: ({ children }) => (
    <ul className="text-ink-soft marker:text-coral my-2 list-disc pl-5 text-[15px] leading-7">
      {children}
    </ul>
  ),
  ol: ({ children }) => (
    <ol className="text-ink-soft marker:text-coral-deep my-2 list-decimal pl-5 text-[15px] leading-7">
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
    <pre className="border-line bg-cream my-3 max-h-96 overflow-auto rounded-[14px] border p-3 text-xs leading-6 [&_code]:bg-transparent [&_code]:p-0">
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
    <div>
      <h3 className="text-ink-faint flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.08em] uppercase">
        <BlocksIcon className="size-3.5" aria-hidden="true" />
        Built from {components.length} {components.length === 1 ? 'component' : 'components'}
      </h3>
      <ul className="mt-2.5 flex flex-wrap gap-2">
        {components.map((component, index) => (
          <li
            className={cn(
              'rounded-full px-3 py-1 text-[13px] font-medium',
              PRIORITY_ACCENTS[index % PRIORITY_ACCENTS.length]
            )}
            key={`${component.componentType}-${component.priority}`}
            title={component.title || undefined}
          >
            {component.componentType}
          </li>
        ))}
      </ul>
    </div>
  );
};

/**
 * Renders the streamed `design.md`: the components it builds on plus a tabbed
 * view of the document — a readable rendered plan and a live Monaco Markdown
 * source that follows the stream as deltas arrive.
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
    <section
      aria-labelledby="design-plan-heading"
      className="border-line bg-paper shadow-soft scroll-mt-24 rounded-[24px] border p-5 sm:p-8"
      id="design-plan"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-coral-deep flex items-center gap-1.5 text-xs font-semibold tracking-[0.08em] uppercase">
            <PaletteIcon className="size-3.5" aria-hidden="true" />
            Design plan
          </p>
          <h2
            className="font-display text-ink mt-1 text-2xl leading-tight"
            id="design-plan-heading"
          >
            How it will look and work
          </h2>
          <p className="text-ink-soft mt-1 text-sm">
            Art direction, theming and a page-by-page layout for your app.
          </p>
        </div>
        {isStreaming ? <StatusPill busy label="Writing" tone="sky" /> : null}
      </div>

      <div className="mt-5 grid gap-5">
        <ComponentInventory components={components} />

        {hasContent ? (
          <Tabs className="w-full gap-3" defaultValue="preview">
            <TabsList className="bg-cream-deep h-9 rounded-full p-1 group-data-horizontal/tabs:h-9">
              <TabsTrigger className={segmentTriggerClassName} value="preview">
                <BookOpenIcon className="size-4" aria-hidden="true" />
                Read
              </TabsTrigger>
              <TabsTrigger className={segmentTriggerClassName} value="source">
                <CodeIcon className="size-4" aria-hidden="true" />
                Markdown
              </TabsTrigger>
            </TabsList>
            <TabsContent value="preview">
              <article className="pt-2">
                <Markdown components={markdownComponents} remarkPlugins={[remarkGfm]}>
                  {markdown}
                </Markdown>
              </article>
            </TabsContent>
            <TabsContent value="source">
              <div className="border-line h-[36rem] overflow-hidden rounded-[18px] border">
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
                ? 'Writing the art direction, theming and page layout...'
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
