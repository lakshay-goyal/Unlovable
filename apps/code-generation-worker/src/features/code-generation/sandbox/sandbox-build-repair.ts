import {
  buildRepairFilesChars,
  codegenModel,
  openRouterUrl,
} from '@repo/utils/config/code-generation';
import { openRouterCompletionResponseSchema } from '@repo/validation-schemas';

import { parseCompletedActions } from '../artifacts/artifact-parser';
import { publishStageLog } from '../legacy/events';
import { getOpenRouterHeaders } from '../legacy/openrouter';
import { getCodeGenerationSystemPrompt } from '../prompts/prompts';

import type { CodeGenerationWorkerJob, GeneratedCodeFile } from '@repo/service-integrations/plans';
export class SandboxBuildRepair {
  constructor(
    private readonly job: CodeGenerationWorkerJob,
    private readonly writtenFiles: ReadonlyMap<string, string>,
    private readonly syncFiles: (files: GeneratedCodeFile[], source: 'incremental') => Promise<void>
  ) {}

  /**
   * Feed a build/start error and the current files back to codegen, apply the
   * returned patch, and report whether any files changed.
   */
  async repairBuildErrors(errorText: string): Promise<boolean> {
    const files: { path: string; content: string }[] = [];
    let budget = buildRepairFilesChars;
    for (const [path, content] of this.writtenFiles) {
      if (budget <= 0) {
        break;
      }
      const clipped = content.length > budget ? content.slice(0, budget) : content;
      files.push({ path, content: clipped });
      budget -= clipped.length;
    }

    if (!files.length) {
      return false;
    }

    await publishStageLog(this.job, {
      stage: 'preview.repair.start',
      level: 'warn',
      message: 'Sending preview error back to codegen for repair.',
      metadata: { files: files.length, errorChars: errorText.length },
    });

    let xml = '';
    try {
      const response = await fetch(openRouterUrl, {
        method: 'POST',
        headers: getOpenRouterHeaders(),
        body: JSON.stringify({
          model: codegenModel,
          messages: [
            {
              role: 'system',
              content: `${getCodeGenerationSystemPrompt(this.job.techStack)}\n\nREPAIR MODE: The generated project failed to build or start in the preview sandbox. Fix the reported error (compile/type/import/CSS/config). Return the SAME Bolt XML format containing ONLY the files that must change, each with full corrected content. Keep changes minimal and targeted; do not add backend services or new features.`,
            },
            {
              role: 'user',
              content: JSON.stringify({
                task: 'fix-preview-errors',
                techStack: this.job.techStack,
                error: errorText,
                files,
              }),
            },
          ],
          stream: false,
          // Disable reasoning for the same reason as the main codegen request:
          // kimi-k2.5 otherwise burns the budget on reasoning and returns empty
          // content. We consume only the XML in `message.content`.
          reasoning: { enabled: false },
        }),
      });

      if (!response.ok) {
        await publishStageLog(this.job, {
          stage: 'preview.repair.failed',
          level: 'warn',
          message: `Repair request failed: HTTP ${response.status}.`,
        });
        return false;
      }

      const data = openRouterCompletionResponseSchema.safeParse(await response.json());
      if (!data.success) {
        await publishStageLog(this.job, {
          stage: 'preview.repair.failed',
          level: 'warn',
          message: 'Repair response did not match the OpenRouter completion shape.',
        });
        return false;
      }
      xml = data.data.choices?.[0]?.message?.content ?? '';
    } catch (error) {
      await publishStageLog(this.job, {
        stage: 'preview.repair.failed',
        level: 'warn',
        message: error instanceof Error ? error.message : 'Repair request error.',
      });
      return false;
    }

    const { files: patched } = parseCompletedActions(xml);

    if (!patched.length) {
      await publishStageLog(this.job, {
        stage: 'preview.repair.no_changes',
        level: 'warn',
        message: 'Repair returned no file changes.',
      });
      return false;
    }

    await this.syncFiles(patched, 'incremental');
    await publishStageLog(this.job, {
      stage: 'preview.repair.applied',
      message: 'Applied codegen repair patch; rebuilding.',
      metadata: { files: patched.length },
    });
    return true;
  }
}
