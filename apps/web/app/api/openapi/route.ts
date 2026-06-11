import { openApiSpec } from '@/features/landing/api-reference/openapi';

export function GET(): Response {
  return Response.json(openApiSpec);
}
