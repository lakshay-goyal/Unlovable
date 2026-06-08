import {
  createCodeGenerationSandboxControlToken,
  type CodeGenerationRequestJob,
} from '@repo/config';
import { getCodegenPreviewTemplate } from '@repo/config/codegen-templates';

import { env } from '../../../config/env';

export class CodeGenerationResponseService {
  enrichForResponse<
    TCodeGeneration extends
      | {
          id: string;
          jobId?: string | null;
          planId: string;
        }
      | null
      | undefined,
  >(
    codeGeneration: TCodeGeneration,
    plan: { id: string; techStack: string; userId: string } | null | undefined
  ) {
    if (!codeGeneration || !plan || !codeGeneration.jobId) {
      return {
        codeGeneration,
        sandboxControl: null,
      };
    }

    const template = getCodegenPreviewTemplate(
      plan.techStack as CodeGenerationRequestJob['techStack']
    );
    const { token, expiresAt } = createCodeGenerationSandboxControlToken({
      jobId: codeGeneration.jobId,
      codeGenerationId: codeGeneration.id,
      planId: plan.id,
      userId: plan.userId,
    });

    return {
      codeGeneration: {
        ...codeGeneration,
        techStack: plan.techStack,
        templateKind: template?.kind ?? null,
      },
      sandboxControl: {
        url: env.codegenerationControlUrl,
        token,
        expiresAt,
        heartbeatIntervalMs: env.codegenerationSandboxHeartbeatIntervalMs,
      },
    };
  }
}

export const codeGenerationResponseService =
  new CodeGenerationResponseService();
