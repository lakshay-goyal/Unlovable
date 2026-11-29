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
