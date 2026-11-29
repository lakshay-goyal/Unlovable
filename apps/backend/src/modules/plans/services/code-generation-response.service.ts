import { DEFAULT_CODEGENERATION_CONTROL_PUBLIC_URL } from '@repo/service-integrations';
import { getCodegenPreviewTemplate } from '@repo/service-integrations/codegen-templates';
import {
  createCodeGenerationSandboxControlToken,
  type CodeGenerationRequestJob,
} from '@repo/service-integrations/plans';

import { env } from '../../../config/env';

class CodeGenerationResponseService {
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
        url: env.codegenerationControlPublicUrl || DEFAULT_CODEGENERATION_CONTROL_PUBLIC_URL,
        token,
        expiresAt,
        heartbeatIntervalMs: env.previewHeartbeatIntervalMs,
      },
    };
  }
}

export const codeGenerationResponseService = new CodeGenerationResponseService();
