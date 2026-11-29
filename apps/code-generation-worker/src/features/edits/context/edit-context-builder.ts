import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';

import { buildRepositoryMapText } from './repo-map';

import type {
  ContextSnippet,
  ContextSourceProvider,
  EditContextRequest,
} from '@repo/shared-types/code-generation-worker/features/edits/context/context-source-provider';
import type {
  EditContext,
  EditContextBuilderContract,
} from '@repo/shared-types/code-generation-worker/features/edits/context/edit-context-builder';

/**
 * Runs every context provider for an edit or repair turn and assembles the prompt context: the
 * repository map, the editable files and any extra snippets (spec 07, R4). A provider that throws is
 * logged and skipped, so one broken source never blocks an edit.
 */

export class EditContextBuilder implements EditContextBuilderContract {
  constructor(private readonly providers: ContextSourceProvider[]) {}

  async buildEditContext(request: EditContextRequest): Promise<EditContext> {
    const context: EditContext = {
      repositoryMapText: buildRepositoryMapText(request.files),
      editableFiles: [],
      extraSnippets: [],
      contextFilePaths: [],
      usedCharacters: 0,
    };

    // One provider after another (not in parallel), so the budget is easy to follow.
    for (const provider of this.providers) {
      const snippets = await this.collectSnippetsSafely(provider, request);
      for (const snippet of snippets) {
        this.addSnippetToContext(context, snippet);
      }
    }
    return context;
  }

  private async collectSnippetsSafely(
    provider: ContextSourceProvider,
    request: EditContextRequest
  ): Promise<ContextSnippet[]> {
    try {
      return await provider.collectContext(request);
    } catch (error) {
      // Safe to continue: the other providers still give the model enough to work with.
      logGenerationPipelineEvent('warn', 'codegen.edit.context.provider_failed', {
        turnId: request.turnId,
        providerName: provider.providerName,
        errorName: error instanceof Error ? error.name : typeof error,
      });
      return [];
    }
  }

  private addSnippetToContext(context: EditContext, snippet: ContextSnippet): void {
    if (snippet.filePath === null) {
      context.extraSnippets.push(snippet);
      context.usedCharacters += snippet.text.length;
      return;
    }
    if (context.contextFilePaths.includes(snippet.filePath)) return;
    context.editableFiles.push({ path: snippet.filePath, content: snippet.text });
    context.contextFilePaths.push(snippet.filePath);
    context.usedCharacters += snippet.text.length;
  }
}
