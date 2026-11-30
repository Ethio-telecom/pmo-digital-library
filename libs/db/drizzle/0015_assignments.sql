CREATE TYPE "public"."submission_status" AS ENUM('submitted', 'graded');--> statement-breakpoint
CREATE TABLE "assignment" (
	"id" text PRIMARY KEY NOT NULL,
	"course_id" text NOT NULL,
	"title" text NOT NULL,
	"instructions" text DEFAULT '' NOT NULL,
	"deadline_at" timestamp NOT NULL,
	"max_marks" integer DEFAULT 100 NOT NULL,
	"allow_late" boolean DEFAULT false NOT NULL,
	"accept_mime_types" text[],
	"max_file_bytes" integer,
	"required_for_completion" boolean DEFAULT false NOT NULL,
	"reminder_hours_before" integer,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "assignment_submission" (
	"id" text PRIMARY KEY NOT NULL,
	"assignment_id" text NOT NULL,
	"enrollment_id" text NOT NULL,
	"status" "submission_status" DEFAULT 'submitted' NOT NULL,
	"text_answer" text,
	"object_key" text,
	"mime_type" text,
	"size_bytes" bigint,
	"submitted_at" timestamp NOT NULL,
	"grade_marks" integer,
	"feedback" text,
	"graded_at" timestamp,
	"graded_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "assignment" ADD CONSTRAINT "assignment_course_id_course_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."course"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment" ADD CONSTRAINT "assignment_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment_submission" ADD CONSTRAINT "assignment_submission_assignment_id_assignment_id_fk" FOREIGN KEY ("assignment_id") REFERENCES "public"."assignment"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment_submission" ADD CONSTRAINT "assignment_submission_enrollment_id_enrollment_id_fk" FOREIGN KEY ("enrollment_id") REFERENCES "public"."enrollment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment_submission" ADD CONSTRAINT "assignment_submission_graded_by_user_id_fk" FOREIGN KEY ("graded_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "assignment_course_idx" ON "assignment" USING btree ("course_id");--> statement-breakpoint
CREATE UNIQUE INDEX "assignment_submission_uidx" ON "assignment_submission" USING btree ("assignment_id","enrollment_id");--> statement-breakpoint
CREATE INDEX "assignment_submission_enrollment_idx" ON "assignment_submission" USING btree ("enrollment_id","assignment_id");--> statement-breakpoint
CREATE UNIQUE INDEX "assignment_submission_object_key_uidx" ON "assignment_submission" USING btree ("object_key");