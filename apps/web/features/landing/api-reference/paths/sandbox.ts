import { sandboxControlServer } from '../servers';

import type { OpenApiDocument } from '@repo/shared-types/web/features/landing/api-reference/openapi';
export const sandboxPaths: OpenApiDocument['paths'] = {
  '/sandbox/heartbeat': {
    servers: [sandboxControlServer],
    post: {
      operationId: 'sandboxHeartbeat',
      summary: 'Keep sandbox alive',
      description:
        'Extends the E2B sandbox timeout while a preview tab is open. Authenticated with a sandbox control token scoped to one code generation.',
      tags: ['Sandbox control'],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/SandboxControlRequest' },
          },
        },
      },
      responses: {
        '200': {
          description: 'Sandbox timeout extended.',
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/SandboxControlResult' } },
          },
        },
        '400': { description: 'Missing token/ID or sandbox not created yet.' },
        '401': { description: 'Invalid or expired sandbox control token.' },
      },
    },
  },
  '/sandbox/stop': {
    servers: [sandboxControlServer],
    post: {
      operationId: 'sandboxStop',
      summary: 'Stop sandbox',
      description: 'Kills the E2B sandbox and marks the preview stopped.',
      tags: ['Sandbox control'],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/SandboxControlRequest' },
          },
        },
      },
      responses: {
        '200': {
          description: 'Sandbox stopped.',
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/SandboxControlResult' } },
          },
        },
        '400': { description: 'Missing token/ID or sandbox not created yet.' },
        '401': { description: 'Invalid or expired sandbox control token.' },
      },
    },
  },
};
