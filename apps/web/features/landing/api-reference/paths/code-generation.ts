import { envelope } from '../response-envelope';
import { backendServer } from '../servers';

import type { OpenApiDocument } from '@repo/shared-types/web/features/landing/api-reference/openapi';
export const codeGenerationPaths: OpenApiDocument['paths'] = {
  '/api/code-generations/{id}': {
    servers: [backendServer],
    get: {
      operationId: 'getCodeGenerationById',
      summary: 'Get code generation by ID',
      description:
        'Returns the code generation with files and actions hydrated from the S3 artifact when available.',
      tags: ['Code generations'],
      security: [{ cookieAuth: [] }],
      parameters: [
        {
          name: 'id',
          in: 'path',
          required: true,
          description: 'Code generation UUID.',
          schema: { type: 'string', format: 'uuid' },
        },
      ],
      responses: {
        '200': {
          description: 'Code generation loaded.',
          content: {
            'application/json': { schema: envelope('#/components/schemas/CodeGeneration') },
          },
        },
        '401': { description: 'No active session.' },
      },
    },
  },
  '/api/code-generations/{id}/events': {
    servers: [backendServer],
    get: {
      operationId: 'streamCodeGenerationEvents',
      summary: 'Stream code generation events (SSE)',
      description:
        'Server-sent events stream of code generation progress. Terminal states are replayed on connect so late subscribers close cleanly. Pings every 25s.',
      tags: ['Code generations'],
      security: [{ cookieAuth: [] }],
      parameters: [
        {
          name: 'id',
          in: 'path',
          required: true,
          description: 'Code generation UUID.',
          schema: { type: 'string', format: 'uuid' },
        },
      ],
      responses: {
        '200': {
          description: 'text/event-stream of CodeGenerationStreamEvent payloads.',
          content: {
            'text/event-stream': {
              schema: { $ref: '#/components/schemas/CodeGenerationStreamEvent' },
            },
          },
        },
        '401': { description: 'No active session.' },
        '404': { description: 'Code generation not found.' },
      },
    },
  },
  '/api/code-generations/{id}/restore-preview': {
    servers: [backendServer],
    post: {
      operationId: 'restoreCodeGenerationPreview',
      summary: 'Restore sandbox preview',
      description:
        'Re-creates the E2B sandbox preview from the stored S3 artifact by enqueueing a restore job.',
      tags: ['Code generations'],
      security: [{ cookieAuth: [] }],
      parameters: [
        {
          name: 'id',
          in: 'path',
          required: true,
          description: 'Code generation UUID.',
          schema: { type: 'string', format: 'uuid' },
        },
      ],
      responses: {
        '202': {
          description: 'Preview restore queued.',
          content: {
            'application/json': { schema: envelope('#/components/schemas/CodeGeneration') },
          },
        },
        '400': { description: 'Stored artifact not ready or job metadata missing.' },
        '401': { description: 'No active session.' },
        '404': { description: 'Code generation not found.' },
        '503': { description: 'Restore queue (Redis) unavailable.' },
      },
    },
  },
};
