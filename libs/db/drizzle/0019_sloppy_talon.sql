CREATE TYPE "public"."library_category_status" AS ENUM('active', 'archived');
--> statement-breakpoint
CREATE TYPE "public"."library_document_status" AS ENUM('draft', 'published', 'unpublished', 'archived');
--> statement-breakpoint
CREATE TABLE "library_category" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"parent_id" text,
	"status" "library_category_status" DEFAULT 'active' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "library_document" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"category_id" text NOT NULL,
	"subcategory_id" text,
	"author" text,
	"issuing_department_id" text,
	"publication_date" timestamp,
	"language" text,
	"cover_object_key" text,
	"status" "library_document_status" DEFAULT 'draft' NOT NULL,
	"is_featured" boolean DEFAULT false NOT NULL,
	"is_important" boolean DEFAULT false NOT NULL,
	"current_version_id" text,
	"published_at" timestamp,
	"expiration_date" timestamp,
	"created_by" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "library_document_tag" (
	"id" text PRIMARY KEY NOT NULL,
	"document_id" text NOT NULL,
	"tag" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "library_document_version" (
	"id" text PRIMARY KEY NOT NULL,
	"document_id" text NOT NULL,
	"version_number" text NOT NULL,
	"object_key" text NOT NULL,
	"file_name" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" bigint NOT NULL,
	"uploaded_by" text NOT NULL,
	"uploaded_at" timestamp DEFAULT now() NOT NULL,
	"change_description" text
);
--> statement-breakpoint
ALTER TABLE "library_document" ADD CONSTRAINT "library_document_category_id_library_category_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."library_category"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "library_document" ADD CONSTRAINT "library_document_subcategory_id_library_category_id_fk" FOREIGN KEY ("subcategory_id") REFERENCES "public"."library_category"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "library_document" ADD CONSTRAINT "library_document_issuing_department_id_department_id_fk" FOREIGN KEY ("issuing_department_id") REFERENCES "public"."department"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "library_document" ADD CONSTRAINT "library_document_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "library_document_tag" ADD CONSTRAINT "library_document_tag_document_id_library_document_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."library_document"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "library_document_version" ADD CONSTRAINT "library_document_version_document_id_library_document_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."library_document"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "library_document_version" ADD CONSTRAINT "library_document_version_uploaded_by_user_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "library_category_parent_idx" ON "library_category" USING btree ("parent_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "library_category_parent_name_uidx" ON "library_category" USING btree ("parent_id","name");
--> statement-breakpoint
CREATE INDEX "library_document_category_idx" ON "library_document" USING btree ("category_id");
--> statement-breakpoint
CREATE INDEX "library_document_status_idx" ON "library_document" USING btree ("status");
--> statement-breakpoint
CREATE UNIQUE INDEX "library_document_tag_uidx" ON "library_document_tag" USING btree ("document_id","tag");
--> statement-breakpoint
CREATE INDEX "library_document_tag_tag_idx" ON "library_document_tag" USING btree ("tag");
--> statement-breakpoint
CREATE UNIQUE INDEX "library_document_version_number_uidx" ON "library_document_version" USING btree ("document_id","version_number");
