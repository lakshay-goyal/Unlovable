import type { OpenApiSchema } from '@repo/shared-types/web/features/landing/api-reference/openapi';
export const envelope = (dataRef: string): OpenApiSchema => {
  return {
    type: 'object',
    required: ['success', 'data', 'message'],
    properties: {
      success: { type: 'boolean', example: true },
      data: { $ref: dataRef },
      message: { type: 'string' },
    },
  };
};
