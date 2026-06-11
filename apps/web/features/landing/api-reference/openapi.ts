/**
 * OpenAPI 3.1 specification for every HTTP/WS surface exposed by the
 * Unlovable platform. This is the single source of truth rendered by the
 * landing-page API reference UI and served as JSON at /api/openapi.
 */

export interface OpenApiSchema {
  type?: string;
  format?: string;
  description?: string;
  enum?: readonly string[];
  items?: OpenApiSchema;
  properties?: Record<string, OpenApiSchema>;
  required?: readonly string[];
  nullable?: boolean;
  example?: unknown;
  $ref?: string;
}

export interface OpenApiParameter {
  name: string;
  in: 'path' | 'query' | 'header' | 'cookie';
  required?: boolean;
  description?: string;
  schema: OpenApiSchema;
}

export interface OpenApiResponse {
  description: string;
  content?: Record<string, { schema: OpenApiSchema }>;
}

export interface OpenApiOperation {
  operationId: string;
  summary: string;
  description?: string;
  tags: readonly string[];
  parameters?: readonly OpenApiParameter[];
  requestBody?: {
    required?: boolean;
    content: Record<string, { schema: OpenApiSchema }>;
  };
  responses: Record<string, OpenApiResponse>;
  security?: ReadonlyArray<Record<string, readonly string[]>>;
}

export interface OpenApiPathItem {
  servers?: ReadonlyArray<{ url: string; description?: string }>;
  get?: OpenApiOperation;
  post?: OpenApiOperation;
}

export interface OpenApiDocument {
  openapi: string;
  info: {
    title: string;
    version: string;
    description: string;
  };
  servers: ReadonlyArray<{ url: string; description?: string }>;
  tags: ReadonlyArray<{ name: string; description: string }>;
  paths: Record<string, OpenApiPathItem>;
  components: {
    securitySchemes: Record<string, unknown>;
    schemas: Record<string, OpenApiSchema>;
  };
}

const backendServer = { url: 'http://localhost:3002', description: 'Backend API' } as const;
const webServer = { url: 'http://localhost:3001', description: 'Web frontend' } as const;
const planOrchestratorServer = {
  url: 'http://localhost:3003',
  description: 'Plan orchestrator',
} as const;
const codegenOrchestratorServer = {
  url: 'http://localhost:3004',
  description: 'Codegen orchestrator',
} as const;
const sandboxControlServer = {
  url: 'http://localhost:3005',
  description: 'Sandbox control',
} as const;

const envelope = (dataRef: string): OpenApiSchema => {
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

export const openApiSpec: OpenApiDocument = {
  openapi: '3.1.0',
  info: {
    title: 'Unlovable Platform API',
    version: '2.0.0',
    description:
      'Every endpoint exposed by the Unlovable services: the backend API (auth, plans, code generations), the plan and codegen orchestrators (WebSocket streaming), the sandbox control plane, and the web frontend health probe.',
  },
  servers: [
    backendServer,
    webServer,
    planOrchestratorServer,
    codegenOrchestratorServer,
    sandboxControlServer,
  ],
  tags: [
    {
      name: 'Authentication',
      description:
        'Better Auth endpoints mounted on the backend under /api/auth. Sessions are cookie-based.',
    },
    {
      name: 'Plans',
      description: 'Create and read AI-generated build plans. All routes require a session.',
    },
    {
      name: 'Code generations',
      description:
        'Approve plans into code generation jobs, read results, stream progress, restore previews.',
    },
    {
      name: 'Streaming',
      description:
        'WebSocket upgrade endpoints on the orchestrators. Authenticate with short-lived stream tokens issued by the backend.',
    },
    {
      name: 'Sandbox control',
      description:
        'E2B sandbox keepalive and shutdown, served by the code generation worker. Authenticated with sandbox control tokens.',
    },
    {
      name: 'Health',
      description: 'Liveness probes for every service.',
    },
  ],
  paths: {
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
    '/ws/plans': {
      servers: [planOrchestratorServer],
      get: {
        operationId: 'planStreamSocket',
        summary: 'Plan progress WebSocket',
        description:
          'WebSocket upgrade. Streams plan generation events (queue position, validation, sections, completion) for one job. Token comes from POST /api/plans.',
        tags: ['Streaming'],
        parameters: [
          {
            name: 'jobId',
            in: 'query',
            required: true,
            description: 'Plan job UUID.',
            schema: { type: 'string', format: 'uuid' },
          },
          {
            name: 'token',
            in: 'query',
            required: true,
            description: 'Short-lived plan stream token issued by the backend.',
            schema: { type: 'string' },
          },
        ],
        responses: {
          '101': { description: 'Switching protocols to WebSocket.' },
          '400': { description: 'Missing jobId or token.' },
          '401': { description: 'Invalid or expired stream token.' },
        },
      },
    },
    '/ws/codegen': {
      servers: [codegenOrchestratorServer],
      get: {
        operationId: 'codegenStreamSocket',
        summary: 'Code generation WebSocket',
        description:
          'WebSocket upgrade. Streams codegen events (XML chunks, file progress, sandbox status) for one job. Token comes from POST /api/plans/{id}/approve.',
        tags: ['Streaming'],
        parameters: [
          {
            name: 'jobId',
            in: 'query',
            required: true,
            description: 'Code generation job UUID.',
            schema: { type: 'string', format: 'uuid' },
          },
          {
            name: 'token',
            in: 'query',
            required: true,
            description: 'Short-lived codegen stream token issued by the backend.',
            schema: { type: 'string' },
          },
        ],
        responses: {
          '101': { description: 'Switching protocols to WebSocket.' },
          '400': { description: 'Missing jobId or token.' },
          '401': { description: 'Invalid or expired stream token.' },
        },
      },
    },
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
    '/health': {
      servers: [backendServer, planOrchestratorServer, codegenOrchestratorServer],
      get: {
        operationId: 'serviceHealth',
        summary: 'Service health',
        description:
          'Liveness probe exposed by the backend (3002), plan orchestrator (3003), and codegen orchestrator (3004).',
        tags: ['Health'],
        responses: {
          '200': { description: 'Service is up.' },
        },
      },
    },
    '/api/health': {
      servers: [webServer],
      get: {
        operationId: 'webHealth',
        summary: 'Web frontend health',
        tags: ['Health'],
        responses: {
          '200': {
            description: 'Web app is up.',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: { status: { type: 'string', example: 'ok' } },
                },
              },
            },
          },
        },
      },
    },
  },
  components: {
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
  },
};
