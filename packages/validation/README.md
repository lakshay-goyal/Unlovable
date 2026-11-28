# @repo/validation

Runtime validation schemas (zod) shared across services: job payload parsers,
LLM output schemas, and schemas for external responses. Types inferred from a
schema (`z.infer`) live beside the schema here; all other types live in
`@repo/types`.

Backend request schemas used by one module stay in that module's `validators/`
folder. Per-service env schemas stay in each service's `config.ts`.
