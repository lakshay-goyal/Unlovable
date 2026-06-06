ALTER TABLE "code_generation" ADD COLUMN "sandbox_status" text;
ALTER TABLE "code_generation" ADD COLUMN "sandbox_id" text;
ALTER TABLE "code_generation" ADD COLUMN "sandbox_template" text;
ALTER TABLE "code_generation" ADD COLUMN "sandbox_preview_url" text;
ALTER TABLE "code_generation" ADD COLUMN "sandbox_port" integer;
ALTER TABLE "code_generation" ADD COLUMN "sandbox_error_message" text;
ALTER TABLE "code_generation" ADD COLUMN "sandbox_started_at" timestamp with time zone;
ALTER TABLE "code_generation" ADD COLUMN "sandbox_ready_at" timestamp with time zone;
