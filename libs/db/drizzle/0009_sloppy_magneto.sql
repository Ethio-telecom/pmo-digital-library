CREATE TABLE "lesson_video" (
	"id" text PRIMARY KEY NOT NULL,
	"lesson_id" text NOT NULL,
	"object_key" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" bigint NOT NULL,
	"duration_seconds" integer,
	"completion_threshold_percent" integer DEFAULT 90 NOT NULL,
	"uploaded_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "lesson_video_lesson_id_unique" UNIQUE("lesson_id")
);
--> statement-breakpoint
CREATE TABLE "lesson_video_caption" (
	"id" text PRIMARY KEY NOT NULL,
	"video_id" text NOT NULL,
	"language" text NOT NULL,
	"label" text NOT NULL,
	"object_key" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lesson_video_rendition" (
	"id" text PRIMARY KEY NOT NULL,
	"video_id" text NOT NULL,
	"label" text NOT NULL,
	"height_px" integer NOT NULL,
	"object_key" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "lesson_video" ADD CONSTRAINT "lesson_video_lesson_id_lesson_id_fk" FOREIGN KEY ("lesson_id") REFERENCES "public"."lesson"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_video" ADD CONSTRAINT "lesson_video_uploaded_by_user_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_video_caption" ADD CONSTRAINT "lesson_video_caption_video_id_lesson_video_id_fk" FOREIGN KEY ("video_id") REFERENCES "public"."lesson_video"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_video_rendition" ADD CONSTRAINT "lesson_video_rendition_video_id_lesson_video_id_fk" FOREIGN KEY ("video_id") REFERENCES "public"."lesson_video"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "lesson_video_object_key_uidx" ON "lesson_video" USING btree ("object_key");--> statement-breakpoint
CREATE UNIQUE INDEX "lesson_video_caption_video_lang_uidx" ON "lesson_video_caption" USING btree ("video_id","language");--> statement-breakpoint
CREATE UNIQUE INDEX "lesson_video_rendition_video_label_uidx" ON "lesson_video_rendition" USING btree ("video_id","label");