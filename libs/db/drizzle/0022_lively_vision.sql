CREATE TYPE "public"."library_document_access_scope" AS ENUM('all', 'department', 'section', 'employee');--> statement-breakpoint
CREATE TABLE "library_document_access" (
	"id" text PRIMARY KEY NOT NULL,
	"document_id" text NOT NULL,
	"scope" "library_document_access_scope" NOT NULL,
	"can_view" boolean DEFAULT true NOT NULL,
	"can_download" boolean DEFAULT true NOT NULL,
	CONSTRAINT "library_document_access_document_id_unique" UNIQUE("document_id")
);
--> statement-breakpoint
CREATE TABLE "library_document_department" (
	"id" text PRIMARY KEY NOT NULL,
	"document_id" text NOT NULL,
	"department_id" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "library_document_employee" (
	"id" text PRIMARY KEY NOT NULL,
	"document_id" text NOT NULL,
	"employee_id" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "library_document_section" (
	"id" text PRIMARY KEY NOT NULL,
	"document_id" text NOT NULL,
	"section_id" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "library_document_access" ADD CONSTRAINT "library_document_access_document_id_library_document_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."library_document"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "library_document_department" ADD CONSTRAINT "library_document_department_document_id_library_document_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."library_document"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "library_document_department" ADD CONSTRAINT "library_document_department_department_id_department_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."department"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "library_document_employee" ADD CONSTRAINT "library_document_employee_document_id_library_document_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."library_document"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "library_document_employee" ADD CONSTRAINT "library_document_employee_employee_id_employee_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employee"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "library_document_section" ADD CONSTRAINT "library_document_section_document_id_library_document_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."library_document"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "library_document_section" ADD CONSTRAINT "library_document_section_section_id_section_id_fk" FOREIGN KEY ("section_id") REFERENCES "public"."section"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "library_document_access_scope_idx" ON "library_document_access" USING btree ("scope");--> statement-breakpoint
CREATE UNIQUE INDEX "library_document_department_uidx" ON "library_document_department" USING btree ("document_id","department_id");--> statement-breakpoint
CREATE INDEX "library_document_department_department_idx" ON "library_document_department" USING btree ("department_id");--> statement-breakpoint
CREATE UNIQUE INDEX "library_document_employee_uidx" ON "library_document_employee" USING btree ("document_id","employee_id");--> statement-breakpoint
CREATE INDEX "library_document_employee_employee_idx" ON "library_document_employee" USING btree ("employee_id");--> statement-breakpoint
CREATE UNIQUE INDEX "library_document_section_uidx" ON "library_document_section" USING btree ("document_id","section_id");--> statement-breakpoint
CREATE INDEX "library_document_section_section_idx" ON "library_document_section" USING btree ("section_id");
--> statement-breakpoint
INSERT INTO "library_document_access" ("id", "document_id", "scope", "can_view", "can_download")
SELECT gen_random_uuid()::text, "id", 'all', true, true
FROM "library_document"
WHERE NOT EXISTS (
  SELECT 1
  FROM "library_document_access"
  WHERE "library_document_access"."document_id" = "library_document"."id"
);