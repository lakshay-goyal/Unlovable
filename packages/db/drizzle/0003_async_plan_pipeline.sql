ALTER TABLE "prompt_plan" ADD COLUMN "job_id" text;
--> statement-breakpoint
ALTER TABLE "prompt_plan" ADD COLUMN "status" text DEFAULT 'saved' NOT NULL;
--> statement-breakpoint
ALTER TABLE "prompt_plan" ADD COLUMN "worker_id" text;
--> statement-breakpoint
ALTER TABLE "prompt_plan" ADD COLUMN "generated_plan" jsonb;
--> statement-breakpoint
ALTER TABLE "prompt_plan" ADD COLUMN "error_message" text;
--> statement-breakpoint
ALTER TABLE "prompt_plan" ADD COLUMN "started_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "prompt_plan" ADD COLUMN "completed_at" timestamp with time zone;
