CREATE TYPE "public"."enrollment_mode" AS ENUM('open', 'approval', 'invite_only');--> statement-breakpoint
ALTER TYPE "public"."enrollment_status" ADD VALUE 'pending_approval';--> statement-breakpoint
ALTER TYPE "public"."enrollment_status" ADD VALUE 'rejected';--> statement-breakpoint
CREATE TABLE "course_prerequisite" (
	"id" text PRIMARY KEY NOT NULL,
	"course_id" text NOT NULL,
	"prerequisite_course_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
DROP INDEX "enrollment_active_uidx";--> statement-breakpoint
ALTER TABLE "course" ADD COLUMN "enrollment_mode" "enrollment_mode" DEFAULT 'invite_only' NOT NULL;--> statement-breakpoint
ALTER TABLE "enrollment" ADD COLUMN "decided_at" timestamp;--> statement-breakpoint
ALTER TABLE "enrollment" ADD COLUMN "decided_by" text;--> statement-breakpoint
ALTER TABLE "course_prerequisite" ADD CONSTRAINT "course_prerequisite_course_id_course_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."course"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_prerequisite" ADD CONSTRAINT "course_prerequisite_prerequisite_course_id_course_id_fk" FOREIGN KEY ("prerequisite_course_id") REFERENCES "public"."course"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "course_prereq_uidx" ON "course_prerequisite" USING btree ("course_id","prerequisite_course_id");--> statement-breakpoint
ALTER TABLE "enrollment" ADD CONSTRAINT "enrollment_decided_by_user_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "enrollment_open_uidx" ON "enrollment" USING btree ("employee_id","course_id") WHERE "enrollment"."status" IN ('active', 'pending_approval');