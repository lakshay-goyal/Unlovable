import { describe, expect, test } from 'bun:test';
import {
  EditApplyPipeline,
  MAXIMUM_FILES_WITH_FALLBACK_CALLS,
} from 'code-generation-worker/src/features/edits/edit-apply-pipeline.ts';
import { LlmCallFailedError } from 'code-generation-worker/src/features/llm/llm-types.ts';

import { applyFileEditsToFiles } from '@repo/project-revisions';

import { FakeLlmStreamClient } from '../../testing/fake-llm-stream-client';

import {
  TEST_EDIT_MODEL,
  TEST_FALLBACK_MODEL,
  loadBaseAppFiles,
  readEditFixture,
} from './__test-helpers__/edit-test-setup';
import { applyEditsWithExactMatchOnly } from './__test-helpers__/exact-match-edit-applier';
import { parseFixtureEditsXml } from './__test-helpers__/fixture-edits-parser';

import type { FileEdit } from '@repo/shared-types/generated-artifact-xml/artifact-xml-types';
import type { RevisionFile } from '@repo/shared-types/project-revisions/revision-types';

const SYSTEM_PROMPT = 'TEST SYSTEM PROMPT';
const FEATURES_PATH = 'src/components/features.tsx';

function createPipeline() {
  const llmStreamClient = new FakeLlmStreamClient(64);
  const pipeline = new EditApplyPipeline({
    applyEdits: applyEditsWithExactMatchOnly,
    parseEdits: parseFixtureEditsXml,
    llmStreamClient,
    fuzzyMinimumSimilarity: 0.9,
    model: TEST_EDIT_MODEL,
    fallbackModel: TEST_FALLBACK_MODEL,
  });
  return { llmStreamClient, pipeline };
}

function runPipeline(pipeline: EditApplyPipeline, baseFiles: RevisionFile[], edits: FileEdit[]) {
  return pipeline.applyEditsWithFallbacks({
    baseFiles,
    edits,
    baseRevisionId: 'rev_1',
    userMessage: 'Make the feature cards bold',
    turnId: 'turn-edit-1',
    systemPrompt: SYSTEM_PROMPT,
  });
}

function contentOf(files: RevisionFile[], path: string): string | undefined {
  return files.find((file) => file.path === path)?.content;
}

function unmatchedPatch(path: string): FileEdit {
  return {
    operation: 'patch',
    path,
    blocks: [{ search: 'THIS TEXT IS NOT IN THE FILE', replace: 'anything' }],
  };
}

describe('edit apply pipeline with fallbacks', () => {
  // TP12 (R9, E5)
  test('TP12 an ambiguous SEARCH is fixed by one self-correct call that receives the full file', async () => {
    const baseFiles = loadBaseAppFiles();
    const featuresBefore = contentOf(baseFiles, FEATURES_PATH)!;
    const { llmStreamClient, pipeline } = createPipeline();
    llmStreamClient.scriptResult({ text: readEditFixture('self-correct-reply.xml') });

    const result = await runPipeline(
      pipeline,
      baseFiles,
      parseFixtureEditsXml(readEditFixture('ambiguous-search-reply.xml')).edits
    );

    expect(result.fileResults).toEqual([
      { path: FEATURES_PATH, status: 'applied', strategy: 'self_correct', changed: true },
    ]);
    expect(result.fallbackCallsMade).toBe(1);
    expect(contentOf(result.files, FEATURES_PATH)).toContain(
      '<article className="font-bold">Vaccinated pets</article>'
    );

    expect(llmStreamClient.requests).toHaveLength(1);
    const request = llmStreamClient.requests[0]!;
    expect(request).toMatchObject({
      purpose: 'edit_self_correct',
      promptVersion: 'edit-self-correct@1',
      model: TEST_EDIT_MODEL,
      fallbackModel: TEST_FALLBACK_MODEL,
      turnId: 'turn-edit-1',
      codeGenerationId: null,
      maxOutputTokens: null,
    });
    expect(request.messages[0]).toEqual({ role: 'system', content: SYSTEM_PROMPT });
    expect(request.messages.at(-1)?.role).toBe('user');
    expect(request.messages.at(-1)?.content).toContain(featuresBefore);
  });

  // TP13 (R9, E6)
  test('TP13 when self-correct also fails, the file-rewrite call fixes the file', async () => {
    const { llmStreamClient, pipeline } = createPipeline();
    llmStreamClient
      .scriptResult({ text: readEditFixture('ambiguous-search-reply.xml') })
      .scriptResult({ text: readEditFixture('file-rewrite-reply.xml') });

    const result = await runPipeline(
      pipeline,
      loadBaseAppFiles(),
      parseFixtureEditsXml(readEditFixture('ambiguous-search-reply.xml')).edits
    );

    expect(result.fileResults).toEqual([
      { path: FEATURES_PATH, status: 'applied', strategy: 'file_rewrite', changed: true },
    ]);
    expect(result.fallbackCallsMade).toBe(2);
    expect(llmStreamClient.requests.map((request) => request.purpose)).toEqual([
      'edit_self_correct',
      'edit_file_rewrite',
    ]);
    expect(llmStreamClient.requests[1]?.promptVersion).toBe('edit-file-rewrite@1');
    const [rewriteEdit] = parseFixtureEditsXml(readEditFixture('file-rewrite-reply.xml')).edits;
    expect(rewriteEdit?.operation).toBe('rewrite');
    expect(contentOf(result.files, FEATURES_PATH)).toBe(
      rewriteEdit?.operation === 'rewrite' ? rewriteEdit.content : 'unexpected fixture'
    );
  });

  // TP14 (R10, E8)
  test('TP14 more than five failing files are all failed without any model call', async () => {
    const baseFiles = loadBaseAppFiles();
    const paths = baseFiles
      .map((file) => file.path)
      .slice(0, MAXIMUM_FILES_WITH_FALLBACK_CALLS + 1);
    expect(paths).toHaveLength(6);
    const { llmStreamClient, pipeline } = createPipeline();

    const result = await runPipeline(pipeline, baseFiles, paths.map(unmatchedPatch));

    expect(MAXIMUM_FILES_WITH_FALLBACK_CALLS).toBe(5);
    expect(result.fallbackCallsMade).toBe(0);
    expect(llmStreamClient.requests).toHaveLength(0);
    expect(result.fileResults.map((fileResult) => fileResult.status)).toEqual(
      paths.map(() => 'failed')
    );
    expect(result.fileResults.map((fileResult) => fileResult.path).sort()).toEqual(
      [...paths].sort()
    );
    expect(result.files).toEqual(baseFiles);
  });

  // TP15 (R9, E9, E10)
  test('TP15 creating an existing file becomes a rewrite and deleting a missing file is accepted unchanged, both without model calls', async () => {
    const { llmStreamClient, pipeline } = createPipeline();
    const newAppContent = 'export default function App() { return <main>New</main>; }\n';

    const result = await runPipeline(pipeline, loadBaseAppFiles(), [
      { operation: 'create', path: 'src/App.tsx', content: newAppContent },
      { operation: 'delete', path: 'src/old-banner.tsx' },
    ]);

    expect(llmStreamClient.requests).toHaveLength(0);
    expect(result.fallbackCallsMade).toBe(0);
    expect(
      [...result.fileResults].sort((left, right) => left.path.localeCompare(right.path))
    ).toEqual([
      { path: 'src/App.tsx', status: 'applied', strategy: 'file_rewrite', changed: true },
      { path: 'src/old-banner.tsx', status: 'applied', strategy: 'delete', changed: false },
    ]);
    expect(contentOf(result.files, 'src/App.tsx')).toBe(newAppContent);
    expect(contentOf(result.files, 'src/old-banner.tsx')).toBeUndefined();
  });

  // TP16 (R10, E16)
  test('TP16 a fallback call that times out becomes that file’s failure', async () => {
    const { llmStreamClient, pipeline } = createPipeline();
    const timeout = () =>
      new LlmCallFailedError('idle_timeout', 'The model stopped sending text for 60 seconds.');
    llmStreamClient.scriptError(timeout()).scriptError(timeout());

    const result = await runPipeline(pipeline, loadBaseAppFiles(), [
      unmatchedPatch('src/components/footer.tsx'),
    ]);

    expect(result.fileResults).toEqual([
      {
        path: 'src/components/footer.tsx',
        status: 'failed',
        reason: 'fallback model call failed: The model stopped sending text for 60 seconds.',
      },
    ]);
  });

  // TP32 (R10)
  test('TP32 deletes of missing files do not count towards the fallback cap', async () => {
    const baseFiles = loadBaseAppFiles();
    const unmatchedPaths = baseFiles.map((file) => file.path).slice(0, 4);
    const { llmStreamClient, pipeline } = createPipeline();
    for (let call = 0; call < 8; call += 1) {
      llmStreamClient.scriptResult({ text: readEditFixture('no-edits-reply.xml') });
    }

    const result = await runPipeline(pipeline, baseFiles, [
      ...unmatchedPaths.map(unmatchedPatch),
      { operation: 'delete', path: 'src/gone-one.tsx' },
      { operation: 'delete', path: 'src/gone-two.tsx' },
    ]);

    expect(result.fallbackCallsMade).toBe(8);
    expect(
      result.fileResults.filter((fileResult) => fileResult.path.startsWith('src/gone-'))
    ).toEqual([
      { path: 'src/gone-one.tsx', status: 'applied', strategy: 'delete', changed: false },
      { path: 'src/gone-two.tsx', status: 'applied', strategy: 'delete', changed: false },
    ]);
  });

  test('TP32 exactly five failing files still get their fallback calls', async () => {
    const baseFiles = loadBaseAppFiles();
    const unmatchedPaths = baseFiles
      .map((file) => file.path)
      .slice(0, MAXIMUM_FILES_WITH_FALLBACK_CALLS);
    const { llmStreamClient, pipeline } = createPipeline();
    for (let call = 0; call < 10; call += 1) {
      llmStreamClient.scriptResult({ text: readEditFixture('no-edits-reply.xml') });
    }

    const result = await runPipeline(pipeline, baseFiles, unmatchedPaths.map(unmatchedPatch));

    expect(result.fallbackCallsMade).toBe(10);
    expect(llmStreamClient.requests).toHaveLength(10);
  });

  // TP35 (R9, R11) — pipeline side
  test('TP35 when the second of two blocks for one path fails, exactly one self-correct call is made for that path', async () => {
    const { llmStreamClient, pipeline } = createPipeline();
    llmStreamClient
      .scriptResult({ text: readEditFixture('no-edits-reply.xml') })
      .scriptResult({ text: readEditFixture('no-edits-reply.xml') });

    await runPipeline(pipeline, loadBaseAppFiles(), [
      {
        operation: 'patch',
        path: 'src/App.tsx',
        blocks: [{ search: '      <Hero />', replace: '      <Hero />\n      <hr />' }],
      },
      {
        operation: 'patch',
        path: 'src/App.tsx',
        blocks: [{ search: 'SECOND BLOCK SEARCH THAT IS MISSING', replace: 'x' }],
      },
    ]);

    const selfCorrectRequests = llmStreamClient.requests.filter(
      (request) => request.purpose === 'edit_self_correct'
    );
    expect(selfCorrectRequests).toHaveLength(1);
    expect(selfCorrectRequests[0]?.messages.at(-1)?.content).toContain(
      'SECOND BLOCK SEARCH THAT IS MISSING'
    );
  });
});

describe('edit apply pipeline with a model path written as ./path', () => {
  test('the self-correct call still shows the failed SEARCH when the model wrote ./ before the path', async () => {
    const llmStreamClient = new FakeLlmStreamClient(64);
    // The real edit engine reports the normalized path (src/...) for an edit written as ./src/....
    const pipeline = new EditApplyPipeline({
      applyEdits: applyFileEditsToFiles,
      parseEdits: parseFixtureEditsXml,
      llmStreamClient,
      fuzzyMinimumSimilarity: 0.9,
      model: TEST_EDIT_MODEL,
      fallbackModel: TEST_FALLBACK_MODEL,
    });
    llmStreamClient.scriptResult({ text: readEditFixture('self-correct-reply.xml') });

    const result = await runPipeline(pipeline, loadBaseAppFiles(), [
      unmatchedPatch(`./${FEATURES_PATH}`),
    ]);

    expect(llmStreamClient.requests).toHaveLength(1);
    expect(llmStreamClient.requests[0]!.messages.at(-1)?.content).toContain(
      'THIS TEXT IS NOT IN THE FILE'
    );
    expect(result.fileResults).toEqual([
      { path: FEATURES_PATH, status: 'applied', strategy: 'self_correct', changed: true },
    ]);
  });
});
