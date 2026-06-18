'use client';

import { Badge } from '@repo/ui-web/components/badge';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@repo/ui-web/components/card';
import { ScrollArea } from '@repo/ui-web/components/scroll-area';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@repo/ui-web/components/tabs';
import { cn } from '@repo/ui-web/lib/utils';
import dynamic from 'next/dynamic';
import { useEffect, useRef } from 'react';
import Markdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';

import type { RetrievedComponent } from '@repo/types';

import type { OnMount } from '@monaco-editor/react';

const MonacoEditor = dynamic(async () => await import('@monaco-editor/react'), {
  ssr: false,
});

/** Element renderers so the markdown preview is styled without a prose plugin. */
const markdownComponents: Components = {
  h1: ({ children }) => (
    <h1 className="mt-6 mb-3 border-b border-[#eeeeec] pb-2 text-xl font-semibold text-[#272724] first:mt-0">
      {children}
    </h1>
  ),
  h2: ({ children }) => (
    <h2 className="mt-6 mb-2 text-lg font-semibold text-[#272724]">{children}</h2>
  ),
  h3: ({ children }) => (
    <h3 className="mt-4 mb-2 text-base font-semibold text-[#272724]">{children}</h3>
  ),
  p: ({ children }) => <p className="my-2 text-sm leading-7 text-[#5f5f5a]">{children}</p>,
  ul: ({ children }) => (
    <ul className="my-2 list-disc pl-5 text-sm leading-7 text-[#5f5f5a]">{children}</ul>
  ),
  ol: ({ children }) => (
    <ol className="my-2 list-decimal pl-5 text-sm leading-7 text-[#5f5f5a]">{children}</ol>
  ),
  li: ({ children }) => <li className="my-1">{children}</li>,
  a: ({ children, href }) => (
    <a className="text-[#ff4b0a] underline underline-offset-2" href={href}>
      {children}
    </a>
  ),
  strong: ({ children }) => <strong className="font-semibold text-[#272724]">{children}</strong>,
  blockquote: ({ children }) => (
    <blockquote className="my-3 border-l-2 border-[#ff4b0a] pl-4 text-sm text-[#6f6f68] italic">
      {children}
    </blockquote>
  ),
  code: ({ children, className }) => (
    <code
      className={cn(
        'rounded bg-[#f1f1ee] px-1.5 py-0.5 font-mono text-[0.85em] text-[#272724]',
        className
      )}
    >
      {children}
    </code>
  ),
  pre: ({ children }) => (
    <pre className="my-3 overflow-x-auto rounded-lg border border-[#eeeeec] bg-[#fafafa] p-3 text-xs leading-6 [&_code]:bg-transparent [&_code]:p-0">
      {children}
    </pre>
  ),
  table: ({ children }) => (
    <div className="my-3 overflow-x-auto">
      <table className="w-full border-collapse text-sm">{children}</table>
    </div>
  ),
  th: ({ children }) => (
    <th className="border border-[#eeeeec] bg-[#fafafa] px-3 py-2 text-left font-semibold text-[#272724]">
      {children}
    </th>
  ),
  td: ({ children }) => (
    <td className="border border-[#eeeeec] px-3 py-2 text-[#5f5f5a]">{children}</td>
  ),
  hr: () => <hr className="my-4 border-[#eeeeec]" />,
};

const ComponentInventory = ({ components }: { components: RetrievedComponent[] }) => {
  if (!components.length) {
    return null;
  }

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-[#272724]">Components from the vector library</h3>
        <Badge variant="secondary">{components.length} ranked</Badge>
      </div>
      <ul className="grid gap-2">
        {components.map((component) => (
          <li
            className="flex items-center justify-between gap-3 rounded-lg border border-[#eeeeec] bg-[#fafafa] px-3 py-2"
            key={`${component.componentType}-${component.priority}`}
          >
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[#ff4b0a]/10 text-xs font-semibold text-[#ff4b0a]">
                {component.priority}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-[#272724]">
                  {component.componentType}
                </p>
                <p className="truncate text-xs text-[#898989]">
                  {component.source || component.title}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Badge variant="secondary">{Math.round(component.similarity * 100)}% match</Badge>
              <Badge variant="secondary">impact {component.impactWeight.toFixed(2)}</Badge>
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
    <Card className="rounded-lg bg-white">
      <CardHeader className="flex-row items-start justify-between gap-4">
        <div>
          <CardTitle>Design plan</CardTitle>
          <CardDescription>
            Theming and component approach generated as <code>design.md</code>.
          </CardDescription>
        </div>
        {isStreaming ? <Badge variant="secondary">Streaming</Badge> : null}
      </CardHeader>
      <CardContent className="grid gap-4">
        <ComponentInventory components={components} />

        {hasContent ? (
          <Tabs className="w-full" defaultValue="preview">
            <TabsList>
              <TabsTrigger value="preview">Preview</TabsTrigger>
              <TabsTrigger value="source">Source</TabsTrigger>
            </TabsList>
            <TabsContent value="preview">
              <ScrollArea className="h-[32rem] rounded-lg border border-[#eeeeec] p-4">
                <Markdown components={markdownComponents} remarkPlugins={[remarkGfm]}>
                  {markdown}
                </Markdown>
              </ScrollArea>
            </TabsContent>
            <TabsContent value="source">
              <div className="h-[32rem] overflow-hidden rounded-lg border border-[#eeeeec]">
                <MonacoEditor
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
                  }}
                  theme="vs-light"
                  value={markdown}
                />
              </div>
            </TabsContent>
          </Tabs>
        ) : (
          <div className="rounded-lg border border-dashed border-[#d8d8d4] p-6 text-sm text-[#6f6f68]">
            {isStreaming
              ? 'Generating the theming and design approach...'
              : 'The design plan will appear here.'}
          </div>
        )}
      </CardContent>
    </Card>
  );
};
