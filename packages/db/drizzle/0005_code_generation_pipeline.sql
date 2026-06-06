CREATE TABLE IF NOT EXISTS "code_generation" (
  "id" text PRIMARY KEY NOT NULL,
  "job_id" text,
  "plan_id" text NOT NULL,
  "user_id" text NOT NULL,
  "status" text DEFAULT 'queued' NOT NULL,
  "worker_id" text,
  "artifact_xml" text,
  "files" jsonb,
  "actions" jsonb,
  "error_message" text,
  "approved_at" timestamp with time zone,
  "started_at" timestamp with time zone,
  "completed_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "code_generation" ADD CONSTRAINT "code_generation_plan_id_prompt_plan_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."prompt_plan"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "code_generation" ADD CONSTRAINT "code_generation_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
