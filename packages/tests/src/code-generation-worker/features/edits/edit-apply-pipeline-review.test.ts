/**
 * Review 07 F2: the pipeline against spec 04's real outcome contract (one outcome per edit, in edit
 * order), using the per-edit test applier instead of the per-path one.
 */
/**
 * Review 07 F2: the pipeline against spec 04's real outcome contract (one outcome per edit, in edit
 * order), using the per-edit test applier instead of the per-path one.
 */
import { describe, expect, test } from 'bun:test';
import {
  EditApplyPipeline,
  MAXIMUM_FILES_WITH_FALLBACK_CALLS,
} from 'code-generation-worker/src/features/edits/edit-apply-pipeline.ts';

import { FakeLlmStreamClient } from '../../testing/fake-llm-stream-client';

import {
  TEST_EDIT_MODEL,
  TEST_FALLBACK_MODEL,
  loadBaseAppFiles,
  readEditFixture,
} from './__test-helpers__/edit-test-setup';
import { buildPatchReplyXml, parseFixtureEditsXml } from './__test-helpers__/fixture-edits-parser';
import { applyEachEditWithExactMatchOnly } from './__test-helpers__/per-edit-exact-match-edit-applier';

import type { FileEdit } from '@repo/shared-types/generated-artifact-xml/artifact-xml-types';
import type { RevisionFile } from '@repo/shared-types/project-revisions/revision-types';

const APP_PATH = 'src/App.tsx';
const HERO_LINE = '      <Hero />';
const FOOTER_LINE = '      <Footer />';

function createPipeline() {
  const llmStreamClient = new FakeLlmStreamClient(64);
  const pipeline = new EditApplyPipeline({
    applyEdits: applyEachEditWithExactMatchOnly,
    parseEdits: parseFixtureEditsXml,
    llmStreamClient,
    fuzzyMinimumSimilarity: 0.9,
    model: TEST_EDIT_MODEL,
    fallbackModel: TEST_FALLBACK_MODEL,
    temperature: 0.2,
  });
  return { llmStreamClient, pipeline };
}

function runPipeline(pipeline: EditApplyPipeline, baseFiles: RevisionFile[], edits: FileEdit[]) {
  return pipeline.applyEditsWithFallbacks({
    baseFiles,
    edits,
    baseRevisionId: 'rev_1',
    userMessage: 'Add a divider and a thank-you line',
    turnId: 'turn-edit-1',
    systemPrompt: 'TEST SYSTEM PROMPT',
  });
}

function contentOf(files: RevisionFile[], path: string): string | undefined {
  return files.find((file) => file.path === path)?.content;
}

function patch(path: string, search: string, replace: string): FileEdit {
  return { operation: 'patch', path, blocks: [{ search, replace }] };
}

function countOf(text: string, part: string): number {
  return text.split(part).length - 1;
}

describe('edit apply pipeline with one engine outcome per edit (review F2)', () => {
  test('two edits for one path that both apply give a single applied result for that path', async () => {
    const { llmStreamClient, pipeline } = createPipeline();

    const result = await runPipeline(pipeline, loadBaseAppFiles(), [
      patch(APP_PATH, HERO_LINE, `${HERO_LINE}\n      <hr />`),
      patch(APP_PATH, FOOTER_LINE, `${FOOTER_LINE}\n      <p>Thanks</p>`),
    ]);

    expect(result.fileResults).toEqual([
      { path: APP_PATH, status: 'applied', strategy: 'exact', changed: true },
    ]);
    expect(llmStreamClient.requests).toHaveLength(0);
  });

  test('a path whose second edit fails is reset to its base content before self-correct and reported once', async () => {
    const baseFiles = loadBaseAppFiles();
    const { llmStreamClient, pipeline } = createPipeline();
    llmStreamClient.scriptResult({
      text: buildPatchReplyXml({
        summary: 'Divider and thank-you line.',
        patches: [
          {
            path: APP_PATH,
            blocks: [
              { search: HERO_LINE, replace: `${HERO_LINE}\n      <hr />` },
              { search: FOOTER_LINE, replace: `${FOOTER_LINE}\n      <p>Thanks</p>` },
            ],
          },
        ],
      }),
    });

    const result = await runPipeline(pipeline, baseFiles, [
      patch(APP_PATH, HERO_LINE, `${HERO_LINE}\n      <hr />`),
      patch(APP_PATH, 'TEXT THAT IS NOT IN APP', 'x'),
    ]);

    expect(result.fileResults).toEqual([
      { path: APP_PATH, status: 'applied', strategy: 'self_correct', changed: true },
    ]);
    expect(llmStreamClient.requests).toHaveLength(1);
    const selfCorrectMessage = llmStreamClient.requests[0]!.messages.at(-1)!.content;
    const shownContent = selfCorrectMessage.slice(
      selfCorrectMessage.indexOf('## Current content'),
      selfCorrectMessage.indexOf('## Your previous edit')
    );
    expect(shownContent).toContain(contentOf(baseFiles, APP_PATH)!);
    expect(shownContent).not.toContain('<hr />');
    const app = contentOf(result.files, APP_PATH)!;
    expect(countOf(app, '<hr />')).toBe(1);
    expect(app).toContain('<p>Thanks</p>');
  });

  test('two failing edits for one path run the fallback ladder once: at most two extra calls', async () => {
    const baseFiles = loadBaseAppFiles();
    const { llmStreamClient, pipeline } = createPipeline();
    llmStreamClient
      .scriptResult({ text: readEditFixture('no-edits-reply.xml') })
      .scriptResult({ text: readEditFixture('no-edits-reply.xml') })
      .scriptResult({ text: readEditFixture('no-edits-reply.xml') })
      .scriptResult({ text: readEditFixture('no-edits-reply.xml') });

    const result = await runPipeline(pipeline, baseFiles, [
      patch(APP_PATH, 'FIRST MISSING TEXT', 'x'),
      patch(APP_PATH, 'SECOND MISSING TEXT', 'y'),
    ]);

    expect(llmStreamClient.requests).toHaveLength(2);
    expect(result.fallbackCallsMade).toBe(2);
    expect(result.fileResults).toEqual([
      expect.objectContaining({ path: APP_PATH, status: 'failed' }),
    ]);
    expect(contentOf(result.files, APP_PATH)).toBe(contentOf(baseFiles, APP_PATH));
  });

  test('the fallback cap counts failed paths, not failed edits', async () => {
    const baseFiles = loadBaseAppFiles();
    const paths = [
      APP_PATH,
      'src/main.tsx',
      'src/components/hero.tsx',
      'src/components/features.tsx',
      'src/components/footer.tsx',
    ];
    expect(paths).toHaveLength(MAXIMUM_FILES_WITH_FALLBACK_CALLS);
    const { llmStreamClient, pipeline } = createPipeline();
    for (let call = 0; call < paths.length * 2; call += 1) {
      llmStreamClient.scriptResult({ text: readEditFixture('no-edits-reply.xml') });
    }

    const result = await runPipeline(pipeline, baseFiles, [
      patch(APP_PATH, 'ANOTHER MISSING TEXT', 'z'),
      ...paths.map((path) => patch(path, 'TEXT THAT IS NOT THERE', 'x')),
    ]);

    expect(result.fallbackCallsMade).toBe(paths.length * 2);
    expect(result.fileResults.map((fileResult) => fileResult.path).sort()).toEqual(
      [...paths].sort()
    );
  });

  test('a create of an existing file followed by a patch of it takes the free rewrite path', async () => {
    const { llmStreamClient, pipeline } = createPipeline();
    const newApp = 'export default function App() {\n  return <main>Hello</main>;\n}\n';

    const result = await runPipeline(pipeline, loadBaseAppFiles(), [
      { operation: 'create', path: APP_PATH, content: newApp },
      patch(APP_PATH, '<main>Hello</main>', '<main>Hello there</main>'),
    ]);

    expect(llmStreamClient.requests).toHaveLength(0);
    expect(result.fileResults).toEqual([
      { path: APP_PATH, status: 'applied', strategy: 'file_rewrite', changed: true },
    ]);
    expect(contentOf(result.files, APP_PATH)).toBe(
      'export default function App() {\n  return <main>Hello there</main>;\n}\n'
    );
  });
});
