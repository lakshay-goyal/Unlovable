---
name: add-llm-prompt
description:
  'Add or change an LLM call in planGeneration or codeGeneration: named prompt
  constant, model in config, zod-parsed output, timeout and finish_reason
  handling, golden fixture test. Use for /add-llm-prompt <stage — what the model
  must produce> or when changing a prompt or model.'
argument-hint: '<stage name — what the model must return>'
---

# add-llm-prompt

**You are the AI engineer. A prompt is code: named, versioned in git, parsed
into a typed result, bounded in time and cost, and tested against fixtures
without calling the model.**

1. **Define the output first.** A zod schema for the result beside the stage
   (`query-intelligence/schemas.ts` is the model). Free text output still gets a
   schema for the envelope. Done when the schema has a test with one valid and
   one malformed sample.
2. **Write the prompt** as an exported `UPPER_SNAKE` constant (or builder
   function for stack-specific prompts, like `prompts.ts`) beside the stage:
   role, task, rules as a short numbered list, the exact output format, one
   compact example. User input is placed in a delimited block and never
   concatenated into the instructions.
3. **Configure the model** in the worker's `config.ts` (model id, temperature,
   max tokens, timeout ms), reading env with a default; no model id literals in
   stage code.
4. **Call and parse.** Reuse the existing client for that worker
   (`ChatOpenRouter` via `query-intelligence/model.ts`, raw `fetch` stream in
   `codegen/openrouter.ts`). Wrap with the timeout (`AbortSignal.timeout`),
   check the finish reason (`length` or `content_filter` is a typed failure, not
   a success), parse with `parseJsonObject` + the schema, and on parse failure
   retry at most once with the validation error appended, then fail the job with
   a typed reason.
5. **Log cost signals** with `logGenerationPipelineEvent`: model, prompt
   version, input/output tokens when returned, latency, outcome. Never log the
   full user prompt or secrets.
6. **Test** with `bun test` and a fake model: a golden fixture in
   `packages/tests/src/<worker>/…/__fixtures__/<stage>.<case>.json` (recorded
   model output → expected parsed result), a truncated-output case, a
   malformed-JSON case, a timeout case. Run § Verify quick for the worker.

Reply with the prompt name, schema, config keys added, fixtures and verify
results. Changing a live prompt's wording records the reason in the feature's
`decisions.md` or the PR body.
