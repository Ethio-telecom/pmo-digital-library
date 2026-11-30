CREATE TABLE "storage_pending_upload" (
	"object_key" text PRIMARY KEY NOT NULL,
	"size_bytes" integer NOT NULL,
	"actor_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "storage_pending_upload_created_idx" ON "storage_pending_upload" USING btree ("created_at");
--> statement-breakpoint
CREATE INDEX "assessment_attempt_assessment_idx" ON "assessment_attempt" USING btree ("assessment_id","started_at");
