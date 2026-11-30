CREATE TYPE "public"."attempt_status" AS ENUM('in_progress', 'submitted', 'pending_manual_grading', 'graded', 'released');--> statement-breakpoint
CREATE TYPE "public"."question_type" AS ENUM('multiple_choice', 'true_false', 'short_answer', 'essay');--> statement-breakpoint
CREATE TABLE "assessment" (
	"id" text PRIMARY KEY NOT NULL,
	"course_id" text NOT NULL,
	"lesson_id" text,
	"title" text NOT NULL,
	"passing_score_percent" integer DEFAULT 70 NOT NULL,
	"max_attempts" integer,
	"time_limit_seconds" integer,
	"available_from" timestamp,
	"available_until" timestamp,
	"required_for_completion" boolean DEFAULT false NOT NULL,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "assessment_answer" (
	"id" text PRIMARY KEY NOT NULL,
	"attempt_id" text NOT NULL,
	"question_id" text NOT NULL,
	"selected_option_id" text,
	"boolean_answer" boolean,
	"text_answer" text,
	"marks_awarded" integer,
	"feedback" text
);
--> statement-breakpoint
CREATE TABLE "assessment_attempt" (
	"id" text PRIMARY KEY NOT NULL,
	"assessment_id" text NOT NULL,
	"enrollment_id" text NOT NULL,
	"status" "attempt_status" DEFAULT 'in_progress' NOT NULL,
	"score_percent" integer,
	"passed" boolean,
	"started_at" timestamp NOT NULL,
	"submitted_at" timestamp,
	"graded_at" timestamp,
	"released_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "assessment_question" (
	"id" text PRIMARY KEY NOT NULL,
	"assessment_id" text NOT NULL,
	"type" "question_type" NOT NULL,
	"prompt" text NOT NULL,
	"position" integer NOT NULL,
	"marks" integer DEFAULT 1 NOT NULL,
	"correct_option_id" text,
	"correct_boolean" boolean,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "assessment_question_option" (
	"id" text PRIMARY KEY NOT NULL,
	"question_id" text NOT NULL,
	"label" text NOT NULL,
	"position" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "assessment" ADD CONSTRAINT "assessment_course_id_course_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."course"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment" ADD CONSTRAINT "assessment_lesson_id_lesson_id_fk" FOREIGN KEY ("lesson_id") REFERENCES "public"."lesson"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment" ADD CONSTRAINT "assessment_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_answer" ADD CONSTRAINT "assessment_answer_attempt_id_assessment_attempt_id_fk" FOREIGN KEY ("attempt_id") REFERENCES "public"."assessment_attempt"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_answer" ADD CONSTRAINT "assessment_answer_question_id_assessment_question_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."assessment_question"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_attempt" ADD CONSTRAINT "assessment_attempt_assessment_id_assessment_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."assessment"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_attempt" ADD CONSTRAINT "assessment_attempt_enrollment_id_enrollment_id_fk" FOREIGN KEY ("enrollment_id") REFERENCES "public"."enrollment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_question" ADD CONSTRAINT "assessment_question_assessment_id_assessment_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."assessment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_question_option" ADD CONSTRAINT "assessment_question_option_question_id_assessment_question_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."assessment_question"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "assessment_course_idx" ON "assessment" USING btree ("course_id");--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_answer_attempt_question_uidx" ON "assessment_answer" USING btree ("attempt_id","question_id");--> statement-breakpoint
CREATE INDEX "assessment_attempt_enrollment_idx" ON "assessment_attempt" USING btree ("enrollment_id","assessment_id");--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_question_position_uidx" ON "assessment_question" USING btree ("assessment_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_question_option_position_uidx" ON "assessment_question_option" USING btree ("question_id","position");