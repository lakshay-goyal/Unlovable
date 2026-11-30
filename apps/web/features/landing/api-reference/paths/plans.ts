import { envelope } from '../response-envelope';
import { backendServer } from '../servers';

import type { OpenApiDocument } from '@repo/shared-types/web/features/landing/api-reference/openapi';
export const plansPaths: OpenApiDocument['paths'] = {
  '/api/plans': {
    servers: [backendServer],
    post: {
      operationId: 'createPlan',
      summary: 'Queue plan generation',
      description:
        'Validates the prompt, persists the plan, enqueues a Redis job, and returns stream credentials for live progress over the plan orchestrator WebSocket.',
      tags: ['Plans'],
      security: [{ cookieAuth: [] }],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['prompt', 'techStack', 'mode'],
              properties: {
                prompt: {
                  type: 'string',
                  description: '1-5000 characters.',
                  example: 'Build a landing page for a coffee subscription startup.',
                },
                techStack: { type: 'string', enum: ['nextjs', 'reactjs', 'react-native'] },
                mode: { type: 'string', enum: ['plan', 'build'] },
              },
            },
          },
        },
      },
      responses: {
        '202': {
          description: 'Plan generation queued.',
          content: {
            'application/json': { schema: envelope('#/components/schemas/PlanQueuedResult') },
          },
        },
        '400': { description: 'Validation failed.' },
        '401': { description: 'No active session.' },
        '503': { description: 'Plan queue (Redis) unavailable.' },
      },
    },
    get: {
      operationId: 'listPlans',
      summary: 'List plans',
      description: 'Returns the signed-in user’s plans with their latest code generation.',
      tags: ['Plans'],
      security: [{ cookieAuth: [] }],
      responses: {
        '200': {
          description: 'Plans loaded.',
          content: {
            'application/json': { schema: envelope('#/components/schemas/PlanList') },
          },
        },
        '401': { description: 'No active session.' },
      },
    },
  },
  '/api/plans/latest': {
    servers: [backendServer],
    get: {
      operationId: 'getLatestPlan',
      summary: 'Get latest plan',
      description:
        'Returns the most recent plan and, if it is still queued or running, fresh stream credentials.',
      tags: ['Plans'],
      security: [{ cookieAuth: [] }],
      responses: {
        '200': {
          description: 'Plan loaded (data.plan may be null).',
          content: {
            'application/json': { schema: envelope('#/components/schemas/PlanWithStream') },
          },
        },
        '401': { description: 'No active session.' },
      },
    },
  },
  '/api/plans/{id}': {
    servers: [backendServer],
    get: {
      operationId: 'getPlanById',
      summary: 'Get plan by ID',
      tags: ['Plans'],
      security: [{ cookieAuth: [] }],
      parameters: [
        {
          name: 'id',
          in: 'path',
          required: true,
          description: 'Plan UUID.',
          schema: { type: 'string', format: 'uuid' },
        },
      ],
      responses: {
        '200': {
          description: 'Plan loaded.',
          content: {
            'application/json': { schema: envelope('#/components/schemas/PlanWithStream') },
          },
        },
        '400': { description: 'Invalid UUID.' },
        '401': { description: 'No active session.' },
      },
    },
  },
  '/api/plans/{id}/approve': {
    servers: [backendServer],
    post: {
      operationId: 'approvePlan',
      summary: 'Approve plan and queue code generation',
      description:
        'Requires a completed, valid plan. Idempotent: an existing active or completed code generation is returned instead of creating a duplicate.',
      tags: ['Code generations'],
      security: [{ cookieAuth: [] }],
      parameters: [
        {
          name: 'id',
          in: 'path',
          required: true,
          description: 'Plan UUID.',
          schema: { type: 'string', format: 'uuid' },
        },
      ],
      responses: {
        '202': {
          description: 'Code generation queued with stream credentials.',
          content: {
            'application/json': {
              schema: envelope('#/components/schemas/CodeGenerationQueuedResult'),
            },
          },
        },
        '200': { description: 'Code generation already exists.' },
        '400': { description: 'Plan not completed, invalid, or missing generated content.' },
        '401': { description: 'No active session.' },
        '404': { description: 'Plan not found.' },
        '503': { description: 'Code generation queue (Redis) unavailable.' },
      },
    },
  },
};
