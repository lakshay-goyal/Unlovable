import type { OpenApiDocument } from '@repo/shared-types/web/features/landing/api-reference/openapi';
export const apiComponents: OpenApiDocument['components'] = {
  securitySchemes: {
    cookieAuth: {
      type: 'apiKey',
      in: 'cookie',
      name: 'better-auth.session_token',
      description: 'Better Auth session cookie set by the sign-in endpoints.',
    },
  },
  schemas: {
    AuthSession: {
      type: 'object',
      properties: {
        session: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            token: { type: 'string' },
            userId: { type: 'string' },
            expiresAt: { type: 'string', format: 'date-time' },
          },
        },
        user: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            name: { type: 'string' },
            email: { type: 'string', format: 'email' },
            image: { type: 'string', nullable: true },
          },
        },
      },
    },
    StreamMetadata: {
      type: 'object',
      description: 'Credentials for connecting to an orchestrator WebSocket.',
      required: ['url', 'token', 'expiresAt'],
      properties: {
        url: {
          type: 'string',
          example: 'ws://localhost:3003/ws/plans?jobId=...&token=...',
        },
        token: { type: 'string' },
        expiresAt: { type: 'string', format: 'date-time' },
      },
    },
    Plan: {
      type: 'object',
      properties: {
        id: { type: 'string', format: 'uuid' },
        jobId: { type: 'string', format: 'uuid', nullable: true },
        userId: { type: 'string' },
        prompt: { type: 'string' },
        techStack: { type: 'string', enum: ['nextjs', 'reactjs', 'react-native'] },
        mode: { type: 'string', enum: ['plan', 'build'] },
        status: {
          type: 'string',
          enum: ['saved', 'queued', 'assigned', 'running', 'completed', 'failed'],
        },
        workerId: { type: 'string', nullable: true },
        queryValidation: { type: 'object', nullable: true },
        queryMeaning: { type: 'object', nullable: true },
        generatedPlan: { type: 'object', nullable: true },
        errorMessage: { type: 'string', nullable: true },
        startedAt: { type: 'string', format: 'date-time', nullable: true },
        completedAt: { type: 'string', format: 'date-time', nullable: true },
        createdAt: { type: 'string', format: 'date-time' },
      },
    },
    PlanQueuedResult: {
      type: 'object',
      properties: {
        plan: { $ref: '#/components/schemas/Plan' },
        jobId: { type: 'string', format: 'uuid' },
        planId: { type: 'string', format: 'uuid' },
        stream: { $ref: '#/components/schemas/StreamMetadata' },
      },
    },
    PlanWithStream: {
      type: 'object',
      properties: {
        plan: { $ref: '#/components/schemas/Plan' },
        stream: { $ref: '#/components/schemas/StreamMetadata' },
      },
    },
    PlanList: {
      type: 'object',
      properties: {
        plans: { type: 'array', items: { $ref: '#/components/schemas/Plan' } },
      },
    },
    CodeGeneration: {
      type: 'object',
      properties: {
        id: { type: 'string', format: 'uuid' },
        planId: { type: 'string', format: 'uuid' },
        jobId: { type: 'string', format: 'uuid', nullable: true },
        status: {
          type: 'string',
          enum: ['queued', 'assigned', 'running', 'completed', 'failed'],
        },
        files: {
          type: 'array',
          description: 'Generated project files parsed from the Bolt XML artifact.',
          items: {
            type: 'object',
            properties: {
              path: { type: 'string' },
              content: { type: 'string' },
            },
          },
        },
        actions: { type: 'array', items: { type: 'object' } },
        sandboxId: { type: 'string', nullable: true },
        previewUrl: { type: 'string', nullable: true },
        errorMessage: { type: 'string', nullable: true },
        createdAt: { type: 'string', format: 'date-time' },
      },
    },
    CodeGenerationQueuedResult: {
      type: 'object',
      properties: {
        id: { type: 'string', format: 'uuid' },
        planId: { type: 'string', format: 'uuid' },
        jobId: { type: 'string', format: 'uuid' },
        status: { type: 'string' },
        stream: { $ref: '#/components/schemas/StreamMetadata' },
      },
    },
    CodeGenerationStreamEvent: {
      type: 'object',
      description: 'Discriminated by the type field.',
      required: ['type', 'jobId', 'codeGenerationId', 'planId', 'createdAt'],
      properties: {
        type: { type: 'string', enum: ['completed', 'error'] },
        jobId: { type: 'string', format: 'uuid' },
        codeGenerationId: { type: 'string', format: 'uuid' },
        planId: { type: 'string', format: 'uuid' },
        workerId: { type: 'string' },
        filesCount: { type: 'integer' },
        actionsCount: { type: 'integer' },
        message: { type: 'string' },
        createdAt: { type: 'string', format: 'date-time' },
      },
    },
    SandboxControlRequest: {
      type: 'object',
      required: ['token', 'codeGenerationId'],
      properties: {
        token: {
          type: 'string',
          description: 'Sandbox control token issued with the code generation response.',
        },
        codeGenerationId: { type: 'string', format: 'uuid' },
      },
    },
    SandboxControlResult: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        stopped: { type: 'boolean' },
        sandboxId: { type: 'string', nullable: true },
      },
    },
  },
};
