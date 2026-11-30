/**
 * Script run in a child process by `edit-log-fields-review.test.ts` (review 07 F5): one successful
 * edit job whose context provider, transcript save and preview enqueue throw errors whose message
 * carries a credential URL. The test reads this process's stderr, where `logGenerationPipelineEvent` writes warnings.
 */

/**
 * Script run in a child process by `edit-log-fields-review.test.ts` (review 07 F5): one successful
 * edit job whose context provider, transcript save and preview enqueue throw errors whose message
 * carries a credential URL. The test reads this process's stderr, where `logGenerationPipelineEvent` writes warnings.
 */
/**
 * Script run in a child process by `edit-log-fields-review.test.ts` (review 07 F5): one successful
 * edit job whose context provider, transcript save and preview enqueue throw errors whose message
 * carries a credential URL. The test reads this process's stderr, where `logGenerationPipelineEvent` writes warnings.
 */
/**
 * Script run in a child process by `edit-log-fields-review.test.ts` (review 07 F5): one successful
 * edit job whose context provider, transcript save and preview enqueue throw errors whose message
 * carries a credential URL. The test reads this process's stderr, where `logGenerationPipelineEvent` writes warnings.
 */
import { EditContextBuilder } from 'code-generation-worker/src/features/edits/context/edit-context-builder.ts';
import { RepositoryFilesContextProvider } from 'code-generation-worker/src/features/edits/context/repository-files-context-provider.ts';

import { createEditJobTestSetup, readEditFixture } from './edit-test-setup';

import type {
  ContextSnippet,
  ContextSourceProvider,
} from '@repo/shared-types/code-generation-worker/features/edits/context/context-source-provider';

export const LEAKY_SECRET_URL = 'https://admin:hunter2@internal.example/bucket';

class LeakyProvider implements ContextSourceProvider {
  readonly providerName = 'leaky-web-crawl';

  async collectContext(): Promise<ContextSnippet[]> {
    throw new TypeError(`fetch failed for ${LEAKY_SECRET_URL}`);
  }
}

if (import.meta.main) {
  const setup = await createEditJobTestSetup({
    overrides: {
      contextBuilder: new EditContextBuilder([
        new RepositoryFilesContextProvider(),
        new LeakyProvider(),
      ]),
    },
  });
  setup.seedCurrentEditTurn();
  setup.llmStreamClient.scriptResult({ text: readEditFixture('hero-dark-edit-reply.xml') });
  setup.revisionStore.saveTurnTranscriptXml = async () => {
    throw new RangeError(`S3 put failed for ${LEAKY_SECRET_URL}`);
  };
  setup.previewJobQueue.enqueueJob = async () => {
    throw new SyntaxError(`Redis refused ${LEAKY_SECRET_URL}`);
  };
  await setup.runEdit();
}
