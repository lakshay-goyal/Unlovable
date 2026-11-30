import type { OpenApiOperation } from '../../api-reference/openapi';

export type HttpMethod = 'get' | 'post';

export interface EndpointEntry {
  id: string;
  method: HttpMethod;
  path: string;
  server?: string;
  operation: OpenApiOperation;
}
