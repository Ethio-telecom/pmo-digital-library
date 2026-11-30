CREATE TABLE "section" (
	"id" text PRIMARY KEY NOT NULL,
	"department_id" text NOT NULL,
	"name" text NOT NULL,
	"manager_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "section" ADD CONSTRAINT "section_department_id_department_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."department"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "section" ADD CONSTRAINT "section_manager_id_employee_id_fk" FOREIGN KEY ("manager_id") REFERENCES "public"."employee"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "section_department_name_uidx" ON "section" USING btree ("department_id","name");--> statement-breakpoint
CREATE INDEX "section_department_idx" ON "section" USING btree ("department_id");--> statement-breakpoint
ALTER TABLE "employee" ADD COLUMN "section_id" text;--> statement-breakpoint
INSERT INTO "section" ("id", "department_id", "name", "created_at", "updated_at")
SELECT 'migrated-section-' || d."id", d."id", 'General', now(), now()
FROM "department" d
WHERE EXISTS (
	SELECT 1 FROM "employee" e WHERE e."department_id" = d."id"
);--> statement-breakpoint
UPDATE "employee" e
SET "section_id" = s."id"
FROM "section" s
WHERE e."department_id" = s."department_id"
	AND s."name" = 'General'
	AND e."department_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "employee" DROP CONSTRAINT "employee_department_id_department_id_fk";--> statement-breakpoint
DROP INDEX "employee_department_idx";--> statement-breakpoint
ALTER TABLE "employee" DROP COLUMN "department_id";--> statement-breakpoint
ALTER TABLE "employee" ADD CONSTRAINT "employee_section_id_section_id_fk" FOREIGN KEY ("section_id") REFERENCES "public"."section"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "employee_section_idx" ON "employee" USING btree ("section_id");
