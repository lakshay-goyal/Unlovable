import { backendServer } from '../servers';

import type { OpenApiDocument } from '@repo/shared-types/web/features/landing/api-reference/openapi';
export const authPaths: OpenApiDocument['paths'] = {
  '/api/auth/sign-up/email': {
    servers: [backendServer],
    post: {
      operationId: 'signUpEmail',
      summary: 'Sign up with email',
      description: 'Creates a user account and starts a cookie session.',
      tags: ['Authentication'],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['name', 'email', 'password'],
              properties: {
                name: { type: 'string', example: 'Ada Lovelace' },
                email: { type: 'string', format: 'email', example: 'ada@example.com' },
                password: { type: 'string', format: 'password' },
              },
            },
          },
        },
      },
      responses: {
        '200': {
          description: 'Account created; session cookie set.',
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/AuthSession' } },
          },
        },
        '422': { description: 'Email already in use or invalid payload.' },
      },
    },
  },
  '/api/auth/sign-in/email': {
    servers: [backendServer],
    post: {
      operationId: 'signInEmail',
      summary: 'Sign in with email',
      tags: ['Authentication'],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['email', 'password'],
              properties: {
                email: { type: 'string', format: 'email' },
                password: { type: 'string', format: 'password' },
              },
            },
          },
        },
      },
      responses: {
        '200': {
          description: 'Signed in; session cookie set.',
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/AuthSession' } },
          },
        },
        '401': { description: 'Invalid credentials.' },
      },
    },
  },
  '/api/auth/sign-in/social': {
    servers: [backendServer],
    post: {
      operationId: 'signInSocial',
      summary: 'Sign in with Google or GitHub',
      description:
        'Returns an OAuth redirect URL. The provider calls back to /api/auth/callback/{provider}.',
      tags: ['Authentication'],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['provider'],
              properties: {
                provider: { type: 'string', enum: ['google', 'github'] },
                callbackURL: { type: 'string', example: 'http://localhost:3001/' },
              },
            },
          },
        },
      },
      responses: {
        '200': {
          description: 'OAuth authorization URL to redirect the browser to.',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  url: { type: 'string' },
                  redirect: { type: 'boolean' },
                },
              },
            },
          },
        },
      },
    },
  },
  '/api/auth/get-session': {
    servers: [backendServer],
    get: {
      operationId: 'getSession',
      summary: 'Get current session',
      tags: ['Authentication'],
      security: [{ cookieAuth: [] }],
      responses: {
        '200': {
          description: 'Current session, or null when not signed in.',
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/AuthSession' } },
          },
        },
      },
    },
  },
  '/api/auth/sign-out': {
    servers: [backendServer],
    post: {
      operationId: 'signOut',
      summary: 'Sign out',
      tags: ['Authentication'],
      security: [{ cookieAuth: [] }],
      responses: {
        '200': { description: 'Session revoked and cookie cleared.' },
      },
    },
  },
};
