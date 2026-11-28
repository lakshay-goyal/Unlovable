CREATE TYPE "public"."llm_call_purpose" AS ENUM('create', 'edit', 'repair', 'edit_self_correct', 'edit_file_rewrite');--> statement-breakpoint
CREATE TYPE "public"."llm_call_status" AS ENUM('succeeded', 'failed');--> statement-breakpoint
CREATE TYPE "public"."preview_session_status" AS ENUM('creating', 'ready', 'paused', 'stopped', 'failed');--> statement-breakpoint
CREATE TYPE "public"."revision_build_status" AS ENUM('unknown', 'passing', 'failing');--> statement-breakpoint
CREATE TYPE "public"."revision_source" AS ENUM('create', 'edit', 'repair', 'revert');--> statement-breakpoint
CREATE TYPE "public"."turn_failure_reason" AS ENUM('llm_timeout', 'llm_truncated', 'llm_provider_error', 'edit_apply_failed', 'no_changes', 'conflict', 'stale_job', 'dead_letter', 'internal_error');--> statement-breakpoint
CREATE TYPE "public"."turn_kind" AS ENUM('create', 'edit', 'repair', 'revert');--> statement-breakpoint
CREATE TYPE "public"."turn_status" AS ENUM('queued', 'running', 'completed', 'failed', 'cancelled');--> statement-breakpoint
CREATE TABLE "llm_call" (
	"id" text PRIMARY KEY NOT NULL,
	"turn_id" text,
	"code_generation_id" text,
	"purpose" "llm_call_purpose" NOT NULL,
	"model" text NOT NULL,
	"prompt_version" text NOT NULL,
	"status" "llm_call_status" NOT NULL,
	"finish_reason" text,
	"input_tokens" integer,
	"output_tokens" integer,
	"cost_usd" double precision,
	"latency_ms" integer NOT NULL,
	"time_to_first_token_ms" integer,
	"continuation_count" integer DEFAULT 0 NOT NULL,
	"error_message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "preview_session" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"user_id" text NOT NULL,
	"revision_id" text,
	"sandbox_id" text,
	"template_alias" text NOT NULL,
	"status" "preview_session_status" DEFAULT 'creating' NOT NULL,
	"preview_url" text,
	"port" integer,
	"package_json_sha256" text,
	"last_heartbeat_at" timestamp with time zone,
	"error_message" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ready_at" timestamp with time zone,
	"paused_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "project" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"tech_stack" text NOT NULL,
	"head_revision_id" text,
	"origin_plan_id" text,
	"design_system_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "revision" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"number" integer NOT NULL,
	"parent_revision_id" text,
	"turn_id" text,
	"source" "revision_source" NOT NULL,
	"snapshot_key" text NOT NULL,
	"manifest_key" text NOT NULL,
	"patch_key" text,
	"sha256" text NOT NULL,
	"bytes" integer NOT NULL,
	"file_count" integer NOT NULL,
	"build_status" "revision_build_status" DEFAULT 'unknown' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "revision_turn_id_unique" UNIQUE("turn_id")
);
--> statement-breakpoint
CREATE TABLE "thread" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"title" text DEFAULT 'Main' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "turn" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"thread_id" text NOT NULL,
	"user_id" text NOT NULL,
	"kind" "turn_kind" NOT NULL,
	"status" "turn_status" DEFAULT 'queued' NOT NULL,
	"job_id" text NOT NULL,
	"user_message" text NOT NULL,
	"assistant_summary" text,
	"plan_id" text,
	"code_generation_id" text,
	"base_revision_id" text,
	"result_revision_id" text,
	"parent_turn_id" text,
	"repair_attempt" integer DEFAULT 0 NOT NULL,
	"turn_xml_key" text,
	"failure_reason" "turn_failure_reason",
	"error_message" text,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "turn_job_id_unique" UNIQUE("job_id")
);
--> statement-breakpoint
ALTER TABLE "code_generation" ADD COLUMN "project_id" text;--> statement-breakpoint
ALTER TABLE "code_generation" ADD COLUMN "turn_id" text;--> statement-breakpoint
ALTER TABLE "llm_call" ADD CONSTRAINT "llm_call_turn_id_turn_id_fk" FOREIGN KEY ("turn_id") REFERENCES "public"."turn"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "preview_session" ADD CONSTRAINT "preview_session_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "preview_session" ADD CONSTRAINT "preview_session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project" ADD CONSTRAINT "project_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project" ADD CONSTRAINT "project_origin_plan_id_prompt_plan_id_fk" FOREIGN KEY ("origin_plan_id") REFERENCES "public"."prompt_plan"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "revision" ADD CONSTRAINT "revision_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "revision" ADD CONSTRAINT "revision_turn_id_turn_id_fk" FOREIGN KEY ("turn_id") REFERENCES "public"."turn"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "thread" ADD CONSTRAINT "thread_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "turn" ADD CONSTRAINT "turn_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "turn" ADD CONSTRAINT "turn_thread_id_thread_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."thread"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "turn" ADD CONSTRAINT "turn_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "turn" ADD CONSTRAINT "turn_plan_id_prompt_plan_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."prompt_plan"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "turn" ADD CONSTRAINT "turn_code_generation_id_code_generation_id_fk" FOREIGN KEY ("code_generation_id") REFERENCES "public"."code_generation"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "llm_call_turn_idx" ON "llm_call" USING btree ("turn_id");--> statement-breakpoint
CREATE INDEX "llm_call_created_idx" ON "llm_call" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "preview_session_one_active_per_project_idx" ON "preview_session" USING btree ("project_id") WHERE status in ('creating', 'ready', 'paused');--> statement-breakpoint
CREATE INDEX "preview_session_status_heartbeat_idx" ON "preview_session" USING btree ("status","last_heartbeat_at");--> statement-breakpoint
CREATE INDEX "preview_session_sandbox_idx" ON "preview_session" USING btree ("sandbox_id");--> statement-breakpoint
CREATE INDEX "project_user_updated_idx" ON "project" USING btree ("user_id","updated_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "revision_project_number_idx" ON "revision" USING btree ("project_id","number");--> statement-breakpoint
CREATE INDEX "revision_project_created_idx" ON "revision" USING btree ("project_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "thread_project_created_idx" ON "thread" USING btree ("project_id","created_at");--> statement-breakpoint
CREATE INDEX "turn_thread_created_idx" ON "turn" USING btree ("thread_id","created_at");--> statement-breakpoint
CREATE INDEX "turn_project_created_idx" ON "turn" USING btree ("project_id","created_at");--> statement-breakpoint
CREATE INDEX "turn_user_status_idx" ON "turn" USING btree ("user_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "turn_one_active_per_project_idx" ON "turn" USING btree ("project_id") WHERE status in ('queued', 'running');--> statement-breakpoint
CREATE INDEX "code_generation_user_created_idx" ON "code_generation" USING btree ("user_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "code_generation_plan_idx" ON "code_generation" USING btree ("plan_id");--> statement-breakpoint
CREATE INDEX "code_generation_project_idx" ON "code_generation" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "prompt_plan_user_created_idx" ON "prompt_plan" USING btree ("user_id","created_at" DESC NULLS LAST);