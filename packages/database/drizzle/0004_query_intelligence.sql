ALTER TABLE "prompt_plan" ADD COLUMN IF NOT EXISTS "query_validation" jsonb;
--> statement-breakpoint
ALTER TABLE "prompt_plan" ADD COLUMN IF NOT EXISTS "query_meaning" jsonb;
