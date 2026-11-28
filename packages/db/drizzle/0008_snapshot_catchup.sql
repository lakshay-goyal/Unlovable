-- Snapshot catch-up for 0004-0007 (made idempotent by hand; see docs/features/001-architecture-revamp/specs/00-foundation-contracts.md).
CREATE TABLE IF NOT EXISTS "code_generation" (
	"id" text PRIMARY KEY NOT NULL,
	"job_id" text,
	"plan_id" text NOT NULL,
	"user_id" text NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"worker_id" text,
	"artifact_xml" text,
	"artifact_s3_key" text,
	"files" jsonb,
	"actions" jsonb,
	"sandbox_status" text,
	"sandbox_id" text,
	"sandbox_template" text,
	"sandbox_preview_url" text,
	"sandbox_port" integer,
	"sandbox_error_message" text,
	"error_message" text,
	"approved_at" timestamp with time zone,
	"started_at" timestamp with time zone,
	"sandbox_started_at" timestamp with time zone,
	"sandbox_ready_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "prompt_plan" ADD COLUMN IF NOT EXISTS "query_validation" jsonb;--> statement-breakpoint
ALTER TABLE "prompt_plan" ADD COLUMN IF NOT EXISTS "query_meaning" jsonb;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "code_generation" ADD CONSTRAINT "code_generation_plan_id_prompt_plan_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."prompt_plan"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "code_generation" ADD CONSTRAINT "code_generation_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;